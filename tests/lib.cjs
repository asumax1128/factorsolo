// ブラウザ試験の共通部品：dist/ を配信し、外部CDNをローカルの同じ版に差し替え、ランキング（GAS）は模擬サーバーにつなぐ。
// 本番のGASには一切つながない（GASのURLへの通信は全て模擬に置き換わる）。
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..');
const GAS_URL = fs.readFileSync(path.join(root, 'config.js'), 'utf8').match(/RANKING_ENDPOINT_URL = '([^']+)'/)[1];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.woff': 'font/woff', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

function serveDist(dir = path.join(root, 'dist')) {
  const srv = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]); const f = path.join(dir, p === '/' ? 'index.html' : p);
    if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('nf'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ srv, url: 'http://127.0.0.1:' + srv.address().port + '/' })));
}

/* 模擬GAS：本番GASと同じ形（GET → {ok, rankingByDifficulty, allRecords} / POST(text/plain JSON) → {ok}）。
   レコードは「送られてきた項目をそのまま保存」する（本番GASが source を保存するかは未確認＝管理人の確認事項）。 */
function mockGas(seed = []) {
  const state = { records: seed.slice(), gets: 0, posts: [], failNextPost: null };
  state.handler = async (route) => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*' } });
    if (req.method() === 'GET') {
      state.gets++;
      const by = { hard: [], normal: [], easy: [] };
      state.records.forEach((r) => (by[r.difficulty] || by.normal).push(r));
      return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ ok: true, rankingByDifficulty: by, allRecords: state.records }) });
    }
    const body = req.postData() || '';
    state.posts.push(body);
    if (state.failNextPost) { const f = state.failNextPost; state.failNextPost = null; return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(f) }); }
    let rec; try { rec = JSON.parse(body); } catch (e) { return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'bad json' }) }); }
    state.records.push(rec);
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  };
  return state;
}

const lib = (p) => fs.readFileSync(path.join(root, 'node_modules', p));
async function newPage(browser, base, gas, { width = 390, height = 844 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true });
  const page = await ctx.newPage(); page.setDefaultTimeout(20000);
  const requests = [], errors = [];
  page.on('request', (r) => requests.push(r.url()));
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await ctx.route('https://unpkg.com/react@18.3.1/**', (r) => r.fulfill({ contentType: 'text/javascript', body: lib('react/umd/react.production.min.js') }));
  await ctx.route('https://unpkg.com/react-dom@18.3.1/**', (r) => r.fulfill({ contentType: 'text/javascript', body: lib('react-dom/umd/react-dom.production.min.js') }));
  await ctx.route('https://unpkg.com/tone@14.8.49/**', (r) => r.fulfill({ contentType: 'text/javascript', body: lib('tone/build/Tone.js') }));
  // Tailwind の本物（cdn.tailwindcss.com）はこの環境から取れないため、同系統のブラウザ版（v4）で代用。見た目の細部は実機で要確認。
  await ctx.route('https://cdn.tailwindcss.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: lib('@tailwindcss/browser/dist/index.global.js') }));
  await ctx.route(/cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/, (r) => r.fulfill({ contentType: 'text/css', body: '' }));
  if (gas) await ctx.route((u) => u.href.startsWith('https://script.google.com/') || u.href.startsWith('https://script.googleusercontent.com/'), gas.handler);
  await page.goto(base);
  await page.waitForSelector('.v7-menu', { timeout: 20000 });
  return { ctx, page, requests, errors };
}
module.exports = { root, GAS_URL, serveDist, mockGas, newPage };
