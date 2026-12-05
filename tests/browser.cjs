// ブラウザ試験（模擬GAS）。仕様書の検証項目1・3・4・5＋緊急停止・連投制限・通信量を確認する。
// 本体（factorfactor）の読み取り側の互換は、本体の index.html から取得・整形の関数をそのまま取り出して確認する（項目1・2）。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { chromium } = require('playwright');
const L = require('./lib.cjs');
const { pick } = require('../tools/list-public-records.cjs');
const R = require('../src/ranking-client.js');
const MAIN = process.env.MAIN_REPO || '/home/user/asumax1128/factorfactor';
let passed = 0;
const ok = (name) => { passed++; console.log('PASS ' + name); };

// ---- ゲームを実際に解く：盤面の状態から正解の2枚を求め、マウスでドラッグして離す ----
async function stateOf(p) {
  return p.evaluate(() => {
    const root = document.getElementById('root'); const key = Object.keys(root).find((k) => k.startsWith('__reactContainer'));
    const q = [root[key]], seen = new Set();
    while (q.length) {
      const n = q.pop(); if (!n || seen.has(n)) continue; seen.add(n);
      if (n.type && n.type.name === 'FactorHunt') {
        let s = n.memoizedState, board = null, poly = null;
        while (s) { const v = s.memoizedState; if (Array.isArray(v) && v.length && v[0] && v[0].factor) board = v.map((x) => ({ id: x.id, factor: x.factor })); if (v && typeof v === 'object' && !Array.isArray(v) && 'x2' in v) poly = v; s = s.next; }
        return { board, poly };
      }
      q.push(n.child, n.sibling);
    }
    return null;
  });
}
async function solveOne(p) {
  const pair = await p.evaluate(async () => {
    const root = document.getElementById('root'); const key = Object.keys(root).find((k) => k.startsWith('__reactContainer'));
    const q = [root[key]], seen = new Set();
    while (q.length) {
      const n = q.pop(); if (!n || seen.has(n)) continue; seen.add(n);
      if (n.type && n.type.name === 'FactorHunt') {
        let s = n.memoizedState, board = null, poly = null;
        while (s) { const v = s.memoizedState; if (Array.isArray(v) && v.length && v[0] && v[0].factor) board = v; if (v && typeof v === 'object' && !Array.isArray(v) && 'x2' in v) poly = v; s = s.next; }
        if (!board || !poly) return null;
        for (let i = 0; i < board.length; i++) for (let j = i + 1; j < board.length; j++) if (polyEqual(multiply(board[i].factor, board[j].factor), poly)) return [board[i].id, board[j].id];
        return null;
      }
      q.push(n.child, n.sibling);
    }
    return null;
  });
  if (!pair) return false;
  const box = async (id) => (await p.locator(`[data-tile-id="${id}"]`).boundingBox());
  const a = await box(pair[0]), b = await box(pair[1]); if (!a || !b) return false;
  await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await p.mouse.down();
  await p.mouse.move((a.x + b.x) / 2 + a.width / 2, (a.y + b.y) / 2 + a.height / 2, { steps: 4 });
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 }); await p.mouse.up();
  return true;
}
async function startGame(p, diffIndex) {
  await p.locator('.v7-diff button').nth(diffIndex).click();
  await p.locator('.v7-go').click();
  await p.waitForFunction(() => document.querySelector('[data-tile-id]'), null, { timeout: 15000 });
}
async function playCorrect(p, n) {
  for (let i = 0; i < n; i++) {
    let done = false;
    for (let k = 0; k < 40 && !done; k++) { await p.waitForTimeout(150); done = await solveOne(p); }
    assert.ok(done, `${i + 1}問目を解けなかった`);
    await p.waitForTimeout(520);
  }
}
const playedScore = (p) => p.evaluate(() => { const el = document.querySelector('[data-score]'); return el ? +el.getAttribute('data-score') : null; });

(async () => {
  const { srv, url } = await L.serveDist();
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const seed = [{ name: '先生', score: 800, caught: 15, difficulty: 'easy' }, { name: 'かこ', score: 300, caught: 10, difficulty: 'easy', source: 'public' }];
  try {
    // ============ 項目3：導線がない ＋ 通信の限定（Firebase に一切つながない／ランキングを開くまで GAS にもつながない） ============
    {
      const gas = L.mockGas(seed); const t = await L.newPage(browser, url, gas); const p = t.page;
      const menuText = await p.locator('body').innerText();
      await p.locator('[data-menu-help]').click(); await p.waitForSelector('[data-next-help]');
      const helpText = await p.locator('body').innerText();
      await p.getByText('タイトルへ戻る').first().click(); await p.waitForSelector('.v7-menu');
      await p.locator('[data-menu-rank]').click(); await p.waitForSelector('.v7-modal-win');
      const rankText = await p.locator('body').innerText();
      const forbidden = /対戦|ボス|レイド|オンライン|ルーム|ゴースト対戦|学びの部屋|デイリー|ログイン|アカウント|ホームへ|プロフィール|レーティング/;
      for (const [name, text] of [['メニュー', menuText], ['あそびかた', helpText], ['ランキング', rankText]]) assert.ok(!forbidden.test(text), `${name}に対戦・ボス等の語がある: ${(text.match(forbidden) || [])[0]}`);
      const links = await p.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')));
      assert.deepEqual(links, [], 'リンクなし');
      const fb = t.requests.filter((u) => /firebase|gstatic\.com\/firebasejs|firebaseio|identitytoolkit|googleapis\.com\/(identitytoolkit|v1)/i.test(u));
      assert.deepEqual(fb, [], 'Firebase への通信なし');
      assert.equal(await p.evaluate(() => typeof window.firebase), 'undefined');
      assert.equal(await p.evaluate(() => typeof WebSocket !== 'undefined' && performance.getEntriesByType('resource').some((r) => /^wss?:/.test(r.name))), false, 'WebSocket（常時接続）なし');
      assert.equal(gas.gets, 1, 'GAS への通信はランキングを開いた1回だけ');
      assert.deepEqual(t.errors, []);
      // 静的：公開物（dist）に導線の語・Firebase の接続情報がない
      const dist = path.join(L.root, 'dist');
      for (const f of ['app.js', 'solo-ui.js', 'index.html', 'ranking-client.js', 'config.js']) {
        const s = fs.readFileSync(path.join(dist, f), 'utf8');
        assert.ok(!/firebase(app|io|database|auth)|apiKey|databaseURL|asumath-games/i.test(s), f + ' に Firebase の接続情報');
        assert.ok(!/(対戦|ボス|レイド|オンライン|ルーム)/.test(s.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')), f + ' に導線の語');
      }
      await t.ctx.close();
      ok('項目3 公開版に対戦・ボスの導線がない／Firebase 通信なし／GAS 通信はランキングを開いた時だけ');
    }

    // ============ 項目1：公開版でプレイ → 登録 → ランキングに載る → 本体の読み取り側にも載る ============
    let mainReaderCheck = null;
    {
      const gas = L.mockGas(seed); const t = await L.newPage(browser, url, gas); const p = t.page;
      await p.locator('input.v7-input').fill('テスター');
      await startGame(p, 0);
      await playCorrect(p, 15); // イージーを実際にクリアする
      await p.waitForSelector('[data-solo-ending]', { timeout: 15000 });
      await p.waitForFunction(() => /登録しました/.test(document.body.innerText), null, { timeout: 15000 });
      assert.equal(gas.posts.length, 1);
      const rec = JSON.parse(gas.posts[0]);
      assert.deepEqual(Object.keys(rec).sort(), ['caught', 'difficulty', 'name', 'score', 'source']);
      assert.equal(rec.source, 'public'); assert.equal(rec.name, 'テスター'); assert.equal(rec.difficulty, 'easy'); assert.equal(rec.caught, 15);
      assert.ok(Number.isInteger(rec.score) && rec.score > 0 && rec.score <= R.maxScore('easy', 15), `実プレイの得点 ${rec.score} が理論上限 ${R.maxScore('easy', 15)} 以内`);
      console.log(`  実プレイ（イージー全問Perfect・即答）: ${rec.score}点 / 理論上限 ${R.maxScore('easy', 15)}点`);
      const shown = await playedScore(p); assert.equal(shown, rec.score, '画面の得点と送信値が一致');
      assert.equal(gas.gets, 0, 'プレイ中・登録後に自動でGASを読みに行かない');
      // 公開版のランキング画面に表示
      await p.getByText('タイトルにもどる').click(); await p.waitForSelector('.v7-menu');
      await p.locator('[data-menu-rank]').click();
      await p.waitForFunction(() => /テスター/.test(document.body.innerText), null, { timeout: 10000 });
      assert.equal(gas.gets, 1);
      // 本体の読み取り側（本体 index.html の fetchNetRanking 等をそのまま実行）にも載る。source の有無で表示は変わらない
      if (fs.existsSync(path.join(MAIN, 'index.html'))) {
        const html = fs.readFileSync(path.join(MAIN, 'index.html'), 'utf8');
        const a = html.indexOf('function compareEntries'), b = html.indexOf('function submitNetScore');
        assert.ok(a > 0 && b > a);
        const code = html.slice(a, b);
        const run = async (records) => {
          const sb = { GAS_ENDPOINT_URL: 'mock://gas', NET_RANKING_DIFF_ORDER: ['hard', 'normal', 'easy'], MEDALS: [], console, setTimeout, Promise, JSON, Math, Number, String, Array, Object, isFinite, Set, Error,
            fetch: async () => ({ ok: true, text: async () => JSON.stringify({ ok: true, allRecords: records }) }) };
          vm.createContext(sb); vm.runInContext(code + '\nthis.fetchNetRanking = fetchNetRanking;', sb);
          return sb.fetchNetRanking();
        };
        const withSrc = await run(gas.records);
        const noSrc = await run(gas.records.map(({ source, ...r }) => r));
        assert.ok(withSrc.byDiff.easy.some((r) => r.name === 'テスター' && r.score === rec.score), '本体の取得関数が公開版の記録を返す');
        assert.equal(JSON.stringify(withSrc), JSON.stringify(noSrc), 'source の有無で本体側の表示結果は変わらない');
        mainReaderCheck = true;
      }
      await t.ctx.close();
      ok('項目1 公開版でクリア→登録→公開版ランキングに表示' + (mainReaderCheck ? '／本体の取得関数でも表示・source有無で同一結果' : '（本体リポジトリ未取得のため本体側の確認は省略）'));
    }

    // ============ 実プレイの得点が理論上限を超えないこと（ノーマルも全問クリア） ============
    {
      const gas = L.mockGas([]); const t = await L.newPage(browser, url, gas); const p = t.page;
      await p.locator('input.v7-input').fill('ノーマル');
      await startGame(p, 1); await playCorrect(p, 30);
      await p.waitForFunction(() => /登録しました/.test(document.body.innerText), null, { timeout: 20000 });
      const rec = JSON.parse(gas.posts[0]);
      assert.equal(rec.caught, 30); assert.ok(rec.score <= R.maxScore('normal', 30));
      console.log(`  実プレイ（ノーマル全問Perfect・即答）: ${rec.score}点 / 理論上限 ${R.maxScore('normal', 30)}点`);
      await t.ctx.close();
      ok('実プレイ（ノーマル30問クリア）の得点が理論上限以内で、そのまま登録できる');
    }

    // ============ 項目4：異常なスコアは公開版から登録できない（ブラウザ内の送信口を直接たたく） ============
    {
      const gas = L.mockGas(seed); const t = await L.newPage(browser, url, gas); const p = t.page;
      const cases = [
        { name: 'x', score: 999999, caught: 15, difficulty: 'easy' }, { name: 'x', score: '500', caught: 15, difficulty: 'easy' }, { name: 'x', score: null, caught: 15, difficulty: 'easy' },
        { name: 'x', score: 1e309, caught: 15, difficulty: 'easy' }, { name: 'x', score: -1, caught: 15, difficulty: 'easy' }, { name: 'x', score: 976, caught: 15, difficulty: 'easy' },
        { name: 'x', score: 50, caught: 99, difficulty: 'easy' }, { name: 'x', score: 50, caught: 3, difficulty: 'nightmare' }, { name: '<img src=x onerror=alert(1)>', score: 50, caught: 3, difficulty: 'easy' },
        { name: 'あいうえおかきくけこさ', score: 50, caught: 3, difficulty: 'easy' }];
      for (const c of cases) {
        const r = await p.evaluate(async (c) => { localStorage.removeItem('fxs_last_submit_at'); try { await FxsRanking.submit(c, { enabled: RANKING_WRITE_ON, url: GAS_ENDPOINT_URL }); return 'SENT'; } catch (e) { return e.code; } }, c);
        assert.equal(r, 'INVALID', JSON.stringify(c) + ' → ' + r);
      }
      assert.equal(gas.posts.length, 0, '異常値は1件も届かない');
      assert.equal(gas.records.length, seed.length);
      // 正常な値は届く（検証が正常値まで止めていないこと）
      const good = await p.evaluate(async () => { localStorage.removeItem('fxs_last_submit_at'); try { await FxsRanking.submit({ name: 'せいじょう', score: 400, caught: 12, difficulty: 'easy' }, { enabled: RANKING_WRITE_ON, url: GAS_ENDPOINT_URL }); return 'SENT'; } catch (e) { return e.code; } });
      assert.equal(good, 'SENT'); assert.equal(gas.posts.length, 1);
      await t.ctx.close();
      ok('項目4 異常なスコア・名前（上限超え・文字列・null・巨大値・負数・範囲外・タグ・長すぎ）は通信前に拒否／正常値は届く');
    }

    // ============ 画面経由：禁止文字つきの名前は登録ボタンが押せず、直しても30秒制限は守られる ============
    {
      const gas = L.mockGas([]); const t = await L.newPage(browser, url, gas); const p = t.page;
      await startGame(p, 0); await playCorrect(p, 3);
      await p.getByRole('button', { name: '✕ やめる' }).click(); // やめる → 得点>0 なので未登録が残る
      await p.waitForSelector('.v7-menu');
      await p.waitForFunction(() => /未登録です/.test(document.body.innerText));
      const input = p.locator('input.v7-input');
      await input.fill('a<b'); await p.waitForSelector('[role=alert]');
      assert.equal(await p.getByText('この記録を登録する').isDisabled().catch(() => true), true);
      await input.fill('ひろし'); await p.getByText('この記録を登録する').click();
      await p.waitForFunction(() => !/未登録です/.test(document.body.innerText));
      assert.equal(gas.posts.length, 1);
      // 直後にもう一度遊んで登録 → 30秒以内なので止まり、メッセージが出る（通信しない）
      await startGame(p, 0); await playCorrect(p, 2);
      await p.getByRole('button', { name: '✕ やめる' }).click(); await p.waitForSelector('.v7-menu');
      // 名前は入力済みなので自動で登録を試み、30秒以内なので止まる（通信しない）
      await p.waitForFunction(() => /あと\d+秒待ってね/.test(document.body.innerText), null, { timeout: 5000 });
      assert.equal(gas.posts.length, 1, '30秒以内の2回目は届かない');
      // 時刻を31秒前に戻すと通る
      await p.evaluate(() => localStorage.setItem('fxs_last_submit_at', String(Date.now() - 31000)));
      await p.getByText('再送信する').click();
      await p.waitForFunction(() => !/未登録です/.test(document.body.innerText), null, { timeout: 5000 });
      assert.equal(gas.posts.length, 2);
      await t.ctx.close();
      ok('連投制限：同一端末は30秒に1回（画面にも理由が出る）／禁止文字の名前は登録ボタンが無効');
    }

    // ============ 緊急停止：PUBLIC_RANKING_WRITE_ENABLED = false で書き込みだけ止まり、閲覧は続く ============
    {
      const gas = L.mockGas(seed); const t = await L.newPage(browser, url, gas); const p = t.page;
      await t.ctx.route('**/config.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(L.root, 'config.js'), 'utf8').replace('PUBLIC_RANKING_WRITE_ENABLED = true', 'PUBLIC_RANKING_WRITE_ENABLED = false') }));
      await p.reload(); await p.waitForSelector('.v7-menu');
      await p.locator('input.v7-input').fill('とめる');
      await startGame(p, 0); await playCorrect(p, 3);
      await p.getByRole('button', { name: '✕ やめる' }).click(); await p.waitForSelector('.v7-menu');
      assert.equal(gas.posts.length, 0, '緊急停止中は何も送らない');
      assert.equal(gas.records.length, seed.length);
      // 結果画面（やめる以外＝ゲームオーバー）でもお休みの案内
      await startGame(p, 0);
      await p.waitForSelector('[data-tile-id]');
      await p.getByRole('button', { name: '✕ やめる' }).click(); await p.waitForSelector('.v7-menu');
      // 閲覧は続く
      await p.locator('[data-menu-rank]').click();
      await p.waitForFunction(() => /先生/.test(document.body.innerText), null, { timeout: 10000 });
      assert.ok(gas.gets >= 1);
      // 送信口を直接たたいても拒否
      const code = await p.evaluate(async () => { try { await FxsRanking.submit({ name: 'x', score: 100, caught: 5, difficulty: 'easy' }, { enabled: RANKING_WRITE_ON, url: GAS_ENDPOINT_URL }); return 'SENT'; } catch (e) { return e.code; } });
      assert.equal(code, 'DISABLED'); assert.equal(gas.posts.length, 0);
      await t.ctx.close();
      ok('緊急停止スイッチ：false で書き込みゼロ・ランキング閲覧は継続');
    }
    // 結果画面での停止表示：全問クリアで確認
    {
      const gas = L.mockGas(seed); const t = await L.newPage(browser, url, gas); const p = t.page;
      await t.ctx.route('**/config.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(L.root, 'config.js'), 'utf8').replace('PUBLIC_RANKING_WRITE_ENABLED = true', 'PUBLIC_RANKING_WRITE_ENABLED = false') }));
      await p.reload(); await p.waitForSelector('.v7-menu');
      await startGame(p, 0); await playCorrect(p, 15);
      await p.waitForSelector('[data-solo-ending]', { timeout: 15000 });
      await p.waitForSelector('[data-ranking-closed]');
      assert.equal(gas.posts.length, 0);
      await t.ctx.close();
      ok('緊急停止中の結果画面に「お休み中」を表示し、通信しない');
    }

    // config.js が読めない（欠落・取得失敗）場合は、書き込みを止める側に倒れる
    {
      const gas = L.mockGas(seed); const t = await L.newPage(browser, url, gas); const p = t.page;
      await t.ctx.route('**/config.js*', (r) => r.fulfill({ status: 404, body: 'nf' }));
      await p.reload(); await p.waitForSelector('.v7-menu');
      await p.locator('input.v7-input').fill('せってい');
      await startGame(p, 0); await playCorrect(p, 3);
      await p.getByRole('button', { name: '✕ やめる' }).click(); await p.waitForSelector('.v7-menu');
      assert.equal(gas.posts.length, 0); assert.equal(gas.records.length, seed.length);
      await t.ctx.close();
      ok('config.js が読めないときも書き込まない（安全側）');
    }

    // ============ 項目5：source=public のレコードだけを抽出できる ============
    {
      const gas = L.mockGas(seed); const t = await L.newPage(browser, url, gas); const p = t.page;
      await p.evaluate(async () => { localStorage.removeItem('fxs_last_submit_at'); await FxsRanking.submit({ name: 'こうかい1', score: 300, caught: 10, difficulty: 'easy' }, { enabled: true, url: GAS_ENDPOINT_URL }); localStorage.removeItem('fxs_last_submit_at'); await FxsRanking.submit({ name: 'こうかい2', score: 1000, caught: 20, difficulty: 'normal' }, { enabled: true, url: GAS_ENDPOINT_URL }); });
      const data = { ok: true, allRecords: gas.records };
      const pub = pick(data);
      assert.deepEqual(pub.map((r) => r.name).sort(), ['かこ', 'こうかい1', 'こうかい2'].sort());
      assert.ok(pub.every((r) => r.source === 'public'));
      assert.ok(!pub.some((r) => r.name === '先生'), 'source のない従来の記録は抽出されない');
      assert.equal(data.allRecords.length - pub.length, 1);
      // CLI
      const f = path.join(require('node:os').tmpdir(), 'fxs-gas-sample.json'); fs.writeFileSync(f, JSON.stringify(data));
      const out = require('node:child_process').execFileSync('node', [path.join(L.root, 'tools/list-public-records.cjs'), f], { encoding: 'utf8' });
      assert.match(out, /全4件のうち source=public は 3件/);
      await t.ctx.close();
      ok('項目5 source=public のレコードだけを抽出（従来レコードは対象外）');
    }
    console.log(`\n${passed} groups passed`);
  } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); }).then(() => process.exit(process.exitCode || 0));
