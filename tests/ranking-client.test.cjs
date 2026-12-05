// ランキング書き込み検証の単体試験（ネットワーク・ブラウザ不要）。
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const R = require('../src/ranking-client.js');
const app = fs.readFileSync(path.join(__dirname, '../src/app.jsx'), 'utf8');

// ---- 上限値の根拠が、ゲーム本体（app.jsx）の定義とずれていないこと ----
test('定数が app.jsx のゲーム定義と一致する', () => {
  const lp = Object.fromEntries([...app.match(/const LEVEL_POINTS = \{([^}]*)\}/)[1].matchAll(/(\d+): (\d+)/g)].map((m) => [m[1], +m[2]]));
  assert.deepEqual(R.LEVEL_POINTS, Object.fromEntries(Object.entries(lp)));
  const cc = Object.fromEntries([...app.match(/const DIFFICULTY_CONFIG = \{([\s\S]*?)\n\};/)[1].matchAll(/(\w+): \{ label: '[^']+', clearCount: (\d+)/g)].map((m) => [m[1], +m[2]]));
  assert.deepEqual(R.CLEAR_COUNT, cc);
  assert.equal(+app.match(/const REVERSE_STAGE_POINTS = (\d+)/)[1], 50);
  assert.equal(+app.match(/const FIXED_PHASE_LAST_Q = (\d+)/)[1], 27);
  const tiers = [...app.match(/const JUDGE_TIERS = \[([\s\S]*?)\];/)[1].matchAll(/recover: (\d+)/g)].map((m) => +m[1]);
  assert.equal(Math.max(...tiers), 25, '体力超過の最大加点（Perfect の回復量）');
  assert.match(app, /const comboMult = 1 \+ combo \* 0\.1;/);
  assert.match(app, /Math\.round\(newCaught \* 15 - elapsedSeconds\)/);
  assert.match(app, /Math\.max\(0, Math\.round\(rawLife - 100\)\)/);
});

test('理論上の最大値（全問Perfect・ノーミス・経過0秒）', () => {
  assert.equal(R.maxScore('easy', 15), 975);
  assert.equal(R.maxScore('normal', 30), 3471);
  assert.equal(R.maxScore('hard', 50), 9221);
  assert.equal(R.maxScore('easy', 0), 0);
  assert.equal(R.maxScore('easy', 16), -1);
  assert.equal(R.maxScore('expert', 3), -1);
  // 1問ごとに必ず増える（途中終了でも上限は caught に連動する）
  for (const d of ['easy', 'normal', 'hard']) for (let n = 1; n <= R.CLEAR_COUNT[d]; n++) assert.ok(R.maxScore(d, n) > R.maxScore(d, n - 1));
});

test('得点の検証：正常値は通り、異常値は弾く', () => {
  const ok = (e) => R.validateEntry(e).ok;
  assert.ok(ok({ score: 500, caught: 14, difficulty: 'easy' }));
  assert.ok(ok({ score: R.maxScore('hard', 50), caught: 50, difficulty: 'hard' }), '上限ちょうどは通る');
  assert.ok(!ok({ score: R.maxScore('hard', 50) + 1, caught: 50, difficulty: 'hard' }), '上限+1は弾く');
  assert.ok(!ok({ score: 99999, caught: 14, difficulty: 'easy' }));
  assert.ok(!ok({ score: 976, caught: 15, difficulty: 'easy' }));
  assert.ok(!ok({ score: '500', caught: 14, difficulty: 'easy' }), '文字列');
  assert.ok(!ok({ score: '9e9', caught: 14, difficulty: 'easy' }));
  assert.ok(!ok({ score: NaN, caught: 14, difficulty: 'easy' }));
  assert.ok(!ok({ score: Infinity, caught: 14, difficulty: 'easy' }));
  assert.ok(!ok({ score: 12.5, caught: 14, difficulty: 'easy' }), '小数');
  assert.ok(!ok({ score: -5, caught: 14, difficulty: 'easy' }));
  assert.ok(!ok({ score: 0, caught: 0, difficulty: 'easy' }));
  assert.ok(!ok({ score: null, caught: 14, difficulty: 'easy' }));
  assert.ok(!ok({ score: 100, caught: '14', difficulty: 'easy' }));
  assert.ok(!ok({ score: 100, caught: 99, difficulty: 'easy' }));
  assert.ok(!ok({ score: 100, caught: -1, difficulty: 'easy' }));
  assert.ok(!ok({ score: 100, caught: 1.5, difficulty: 'easy' }));
  assert.ok(!ok({ score: 100, caught: 3, difficulty: 'extreme' }));
  assert.ok(!ok({ score: 100, caught: 3, difficulty: '__proto__' }));
  assert.ok(!ok({ score: 100, caught: 3, difficulty: 'toString' }));
  assert.ok(!ok(null)); assert.ok(!ok('x'));
});

test('名前の検証：10文字まで、< > & " \' と制御文字は禁止', () => {
  assert.ok(R.validateName('てるい').ok);
  assert.equal(R.validateName('  ほげ  ').name, 'ほげ');
  assert.ok(R.validateName('1234567890').ok);
  assert.ok(!R.validateName('12345678901').ok);
  assert.ok(R.validateName('😀😀😀😀😀😀😀😀😀😀').ok, '絵文字は1文字として数える（10個まで）');
  assert.ok(!R.validateName('😀😀😀😀😀😀😀😀😀😀😀').ok);
  for (const bad of ['<b>', 'a>b', 'a&b', 'a"b', "a'b", 'a\u0000b', 'a\nb', 'a\tb', 'a\u007Fb', 'a\u0085b', 'a b']) assert.ok(!R.validateName(bad).ok, JSON.stringify(bad));
  assert.ok(!R.validateName('').ok); assert.ok(!R.validateName('   ').ok);
  assert.ok(!R.validateName(123).ok); assert.ok(!R.validateName(null).ok); assert.ok(!R.validateName({}).ok);
});

function env({ now = 1_000_000, last = null, enabled = true, respond } = {}) {
  const store = new Map(last == null ? [] : [[R.LAST_KEY, String(last)]]);
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) };
  const calls = [];
  const fetch = async (url, init) => { calls.push({ url, init }); return respond ? respond() : { ok: true, json: async () => ({ ok: true }) }; };
  return { store, calls, opts: { enabled, url: 'https://example.invalid/exec', storage, now, fetch } };
}
const good = { name: 'テスト', score: 400, caught: 12, difficulty: 'easy' };

test('送信：source=public が付き、決まった項目だけが送られる', async () => {
  const e = env();
  await R.submit({ ...good, extra: 'x', source: 'school', __proto__x: 1 }, e.opts);
  assert.equal(e.calls.length, 1);
  const body = JSON.parse(e.calls[0].init.body);
  assert.deepEqual(body, { name: 'テスト', score: 400, caught: 12, difficulty: 'easy', source: 'public' });
  assert.equal(e.calls[0].init.method, 'POST');
  assert.equal(e.calls[0].init.headers['Content-Type'], 'text/plain;charset=utf-8');
});

test('緊急停止：enabled が true 以外なら通信しない', async () => {
  for (const enabled of [false, undefined, null, 'true', 1]) {
    const e = env(); e.opts.enabled = enabled;
    await assert.rejects(R.submit(good, e.opts), (err) => err.code === 'DISABLED');
    assert.equal(e.calls.length, 0);
    assert.equal(e.store.size, 0, '連投制限の時刻も記録しない');
  }
  const e = env(); e.opts.url = '';
  await assert.rejects(R.submit(good, e.opts), (err) => err.code === 'DISABLED');
});

test('異常値は通信せず弾く', async () => {
  for (const bad of [{ ...good, score: 999999 }, { ...good, score: '400' }, { ...good, score: NaN }, { ...good, name: '<script>' }, { ...good, name: '12345678901' }, { ...good, difficulty: 'x' }]) {
    const e = env();
    await assert.rejects(R.submit(bad, e.opts), (err) => err.code === 'INVALID');
    assert.equal(e.calls.length, 0);
  }
});

test('連投制限：30秒に1回', async () => {
  const e = env({ now: 1_000_000 });
  await R.submit(good, e.opts);
  await assert.rejects(R.submit(good, { ...e.opts, now: 1_000_000 + 29_999 }), (err) => err.code === 'RATE_LIMIT' && /あと1秒/.test(err.message));
  assert.equal(e.calls.length, 1);
  await R.submit(good, { ...e.opts, now: 1_000_000 + 30_000 });
  assert.equal(e.calls.length, 2);
  // 時計を戻した形跡（最終登録が未来）は永久ブロックにしない
  const f = env({ now: 1_000_000, last: 1_000_000 + 3_600_000 });
  await R.submit(good, f.opts); assert.equal(f.calls.length, 1);
  // 保存できない端末（storage なし）でも送信は動く
  const g = env(); g.opts.storage = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  await R.submit(good, g.opts); assert.equal(g.calls.length, 1);
});

test('サーバー側の失敗は成功扱いにしない', async () => {
  await assert.rejects(R.submit(good, env({ respond: () => ({ ok: true, json: async () => ({ ok: false, error: 'nope' }) }) }).opts), (e) => e.code === 'SERVER' && e.message === 'サーバーエラー');
  await assert.rejects(R.submit(good, env({ respond: () => ({ ok: true, json: async () => { throw new Error('html'); } }) }).opts), (e) => e.code === 'SERVER');
  await assert.rejects(R.submit(good, env({ respond: () => { throw new TypeError('fetch failed'); } }).opts), (e) => e.code === 'NETWORK');
});

test('GAS のエラーコードをやさしい表示に直す（closed→お休み中=DISABLED / busy / invalid）', async () => {
  const rej = (error) => R.submit(good, env({ respond: () => ({ ok: true, json: async () => ({ ok: false, error }) }) }).opts);
  await assert.rejects(rej('closed'), (e) => e.code === 'DISABLED' && /お休み中/.test(e.message));
  await assert.rejects(rej('busy'), (e) => e.code === 'SERVER' && /混み合って/.test(e.message));
  await assert.rejects(rej('invalid score'), (e) => e.code === 'INVALID' && /score/.test(e.message));
});
