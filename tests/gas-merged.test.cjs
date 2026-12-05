// GAS（admin/gas/Code.merged.gs）の動作を、Node 上に作った簡易スプレッドシートで確認する。
// 現行コード（Code.current.gs＝管理人から受け取った v8）と同じデータ・同じ入力で動かして比べる。
// これは「テスト用コピー」での実機確認の代わりではない（実機確認は ROLLOUT.md の手順で管理人が行う）。
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const dir = path.join(__dirname, '../admin/gas');
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const R = require('../src/ranking-client.js');

class Range {
  constructor(sheet, r, c, nr, nc) { Object.assign(this, { sheet, r, c, nr: nr || 1, nc: nc || 1 }); }
  getValue() { const row = this.sheet.rows[this.r - 1]; return row && row[this.c - 1] !== undefined ? row[this.c - 1] : ''; }
  setValue(v) { this.sheet.set(this.r, this.c, v); return this; }
  getValues() { const out = []; for (let i = 0; i < this.nr; i++) { const row = []; for (let j = 0; j < this.nc; j++) { const x = (this.sheet.rows[this.r - 1 + i] || [])[this.c - 1 + j]; row.push(x === undefined ? '' : x); } out.push(row); } return out; }
  setValues(vs) { vs.forEach((row, i) => row.forEach((v, j) => this.sheet.set(this.r + i, this.c + j, v))); return this; }
  setNumberFormat(f) { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sheet.formats[(this.r + i) + ',' + (this.c + j)] = f; return this; }
}
class Sheet {
  constructor(name, rows = []) { this.name = name; this.rows = rows.map((r) => r.slice()); this.formats = {}; }
  set(r, c, v) { while (this.rows.length < r) this.rows.push([]); const row = this.rows[r - 1]; while (row.length < c) row.push(''); row[c - 1] = v; }
  appendRow(a) { this.rows.push(a.slice()); }
  getLastRow() { return this.rows.length; }
  getLastColumn() { return Math.max(0, ...this.rows.map((r) => r.length)); }
  getDataRange() { const w = this.getLastColumn(); return { getValues: () => this.rows.map((r) => { const x = r.slice(); while (x.length < w) x.push(''); return x; }) }; }
  getRange(r, c, nr, nc) { return new Range(this, r, c, nr, nc); }
  deleteRow(r) { this.rows.splice(r - 1, 1); }
  copyTo(ss) { const s = new Sheet('Copy of ' + this.name, this.rows); ss.sheets.push(s); s.setName = (n) => { s.name = n; return s; }; return s; }
}
function makeEnv(src, rows, { patch } = {}) {
  const ss = { sheets: [new Sheet('ranking', rows)], getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }, insertSheet(n) { const s = new Sheet(n); this.sheets.push(s); return s; } };
  const cache = new Map(), logs = [];
  const sb = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss },
    LockService: { getScriptLock: () => ({ tryLock() { return true; }, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: (k) => (cache.has(k) ? cache.get(k) : null), put: (k, v) => cache.set(k, v) }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ t, setMimeType() { return this; }, getContent() { return t; } }) },
    Utilities: { formatDate: () => '20261205_000000' }, Logger: { log: (m) => logs.push(m) }, JSON, Math, Date, Number, String, Array, Object, isFinite, Error,
  };
  vm.createContext(sb);
  vm.runInContext(patch ? patch(src) : src, sb);
  const post = (obj) => JSON.parse(sb.doPost({ postData: { contents: typeof obj === 'string' ? obj : JSON.stringify(obj) } }).getContent());
  const get = () => sb.doGet({}).getContent();
  return { ss, sheet: ss.sheets[0], sb, post, get, logs, cache };
}

// 既存データ（合成。本物の生徒データは使わない）：期間内・期間外・文字列の日時・日時なし、理論上限を超える古い記録3件を含む
const D = (s) => new Date(s);
const HEAD = ['日時', 'なまえ', 'スコア', '捕獲数', '難易度'];
const SEED = [HEAD,
  [D('2026-08-05T10:00:00'), 'あいう', 800, 15, 'easy'], [D('2026-08-06T10:00:00'), 'かきく', 2800, 30, 'normal'], [D('2026-08-07T10:00:00'), 'さしす', 6100, 50, 'hard'],
  [D('2026-07-01T10:00:00'), 'おおむかし', 500, 12, 'easy'], ['2026/08/10 12:00:00', 'もじれつ', 640, 13, 'easy'], ['', 'ひづけなし', 300, 9, 'easy'],
  [D('2026-08-08T10:00:00'), 'ふるい1', 5340, 23, 'hard'], [D('2026-08-08T10:01:00'), 'ふるい2', 729, 14, 'easy'], [D('2026-08-08T10:02:00'), 'ふるい3', 698, 14, 'easy'],
  [D('2026-08-09T10:00:00'), 'ゼロ', 0, 3, 'easy'], [D('2026-08-09T10:00:00'), '壊れ', 'abc', 3, 'easy']];
const CUR = read('Code.current.gs'), MRG = read('Code.merged.gs');

test('v9 は v8 に対して追加だけ（既存の行は1行も削っていない）', () => {
  const cur = CUR.split('\n'), mrg = MRG.split('\n');
  let j = 0; for (const line of cur) { while (j < mrg.length && mrg[j] !== line) j++; assert.ok(j < mrg.length, '現行の行が見つからない: ' + line); j++; }
});

test('既存データの読み取り（doGet）は v8 と完全に同一（上限超えの3件も含めそのまま返る）', () => {
  const a = makeEnv(CUR, SEED), b = makeEnv(MRG, SEED);
  assert.equal(b.get(), a.get());
  const out = JSON.parse(b.get());
  for (const n of ['ふるい1', 'ふるい2', 'ふるい3']) assert.ok(out.allRecords.some((r) => r.name === n), n + ' が返る');
  assert.ok(out.allRecords.every((r) => !('source' in r)), '既存レコードに source は付かない');
});

test('本体からの登録（source なし）は v8 と同一の挙動・同一の行（5列）', () => {
  const inputs = [{ name: 'テスト', score: 400, caught: 12, difficulty: 'easy' }, { name: '12345678901234', score: 100, caught: 3, difficulty: 'easy' }, { score: 100, caught: 3, difficulty: 'weird' },
    { name: 'x', score: 100000, caught: 3, difficulty: 'easy' }, { name: 'x', score: 100, caught: 99999, difficulty: 'easy' }, { name: 'x', score: 'abc', caught: 3, difficulty: 'easy' },
    { name: 'x', score: 99999, caught: 50, difficulty: 'hard' }, { name: 'x', score: 100, caught: 3, difficulty: 'easy', source: 'school' }, { name: 'x', score: 100, caught: 3, difficulty: 'easy', source: 'other' }, 'not json'];
  const a = makeEnv(CUR, SEED), b = makeEnv(MRG, SEED);
  for (const i of inputs) assert.deepEqual(b.post(i), a.post(i), JSON.stringify(i));
  const strip = (rows) => rows.slice(SEED.length).map((r) => [r[1], r[2], r[3], r[4]]);
  assert.deepEqual(strip(b.sheet.rows), strip(a.sheet.rows));
  assert.ok(b.sheet.rows.slice(SEED.length).every((r) => r.length === 5), '本体の行は5列のまま（F列に何も書かない）');
  assert.equal(b.get().length > 0, true);
  assert.equal(b.get(), a.get(), '登録後の読み取りも v8 と同一');
});

const pub = (o) => ({ name: 'こうかい', score: 400, caught: 12, difficulty: 'easy', source: 'public', ...o });

test('公開版の登録：source が F列に保存され、読み取りでは source が付く', () => {
  const e = makeEnv(MRG, SEED);
  assert.equal(e.sheet.rows[0][5], undefined, '最初は F1 が空');
  assert.deepEqual(e.post(pub({ name: '  ひろし  ' })), { ok: true });
  assert.equal(e.sheet.rows[0][5], 'source', 'F1 に見出し');
  const row = e.sheet.rows[e.sheet.rows.length - 1];
  assert.deepEqual([row[1], row[2], row[3], row[4], row[5]], ['ひろし', 400, 12, 'easy', 'public']);
  assert.ok(row[0] instanceof Date);
  const out = JSON.parse(e.get());
  assert.deepEqual(out.allRecords.find((r) => r.name === 'ひろし'), { name: 'ひろし', score: 400, caught: 12, difficulty: 'easy', source: 'public' });
  // 既存レコードは公開版の追加後も変わらない
  const before = JSON.parse(makeEnv(MRG, SEED).get()).allRecords;
  assert.deepEqual(out.allRecords.filter((r) => !r.source), before);
});

test('公開版の異常な書き込みは弾かれ、シートは1行も増えない', () => {
  const e = makeEnv(MRG, SEED); const n = e.sheet.rows.length;
  const bad = [pub({ score: 976, caught: 15 }), pub({ score: 99999 }), pub({ score: '400' }), pub({ score: null }), pub({ score: 12.5 }), pub({ score: -1 }), pub({ score: 0 }), pub({ caught: 99 }), pub({ caught: '12' }), pub({ caught: 1.5 }),
    pub({ difficulty: 'nightmare' }), pub({ difficulty: 'hasOwnProperty' }), pub({ name: '<b>' }), pub({ name: 'a&b' }), pub({ name: "a'b" }), pub({ name: 'a"b' }), pub({ name: '12345678901' }), pub({ name: '' }), pub({ name: 123 }), pub({ name: 'a\nb' }),
    pub({ score: 1e309 })];
  for (const b of bad) { const r = e.post(b); assert.equal(r.ok, false, JSON.stringify(b)); assert.match(r.error, /^invalid (score|caught|difficulty|name)$/); }
  assert.equal(e.sheet.rows.length, n);
  assert.equal(e.sheet.rows[0][5], undefined, '拒否だけなら見出しも足さない');
});

test('公開版の上限はクライアント（ranking-client.js）と同じ値', () => {
  const e = makeEnv(MRG, SEED);
  for (const [d, N] of [['easy', 15], ['normal', 30], ['hard', 50]]) for (let c = 0; c <= N; c++) assert.equal(e.sb.maxScore_(d, c), R.maxScore(d, c), d + c);
  const e2 = makeEnv(MRG, SEED);
  assert.deepEqual(e2.post(pub({ score: 975, caught: 15 })), { ok: true });
  assert.deepEqual(e2.post(pub({ score: 976, caught: 15 })), { ok: false, error: 'invalid score' });
});

test('名前が = や + で始まっても、数式にならないよう書式なしテキストで保存する', () => {
  const e = makeEnv(MRG, SEED);
  assert.deepEqual(e.post(pub({ name: '=SUM(1)' })), { ok: true });
  const r = e.sheet.rows.length;
  assert.equal(e.sheet.formats[r + ',2'], '@'); assert.equal(e.sheet.rows[r - 1][1], '=SUM(1)');
});

test('サーバー側の緊急停止：PUBLIC_WRITE_ENABLED=false で公開版だけ止まり、本体と読み取りは動く', () => {
  const e = makeEnv(MRG, SEED, { patch: (s) => s.replace('const PUBLIC_WRITE_ENABLED = true;', 'const PUBLIC_WRITE_ENABLED = false;') });
  const n = e.sheet.rows.length;
  assert.deepEqual(e.post(pub()), { ok: false, error: 'closed' });
  assert.equal(e.sheet.rows.length, n);
  assert.deepEqual(e.post({ name: 'せいと', score: 300, caught: 10, difficulty: 'easy' }), { ok: true }, '本体の登録は止まらない');
  assert.equal(JSON.parse(e.get()).ok, true);
});

test('総量制限：公開版全体で1分あたり上限を超えると busy（本体は影響なし）', () => {
  const e = makeEnv(MRG, SEED); const lim = vm.runInContext('PUBLIC_MAX_WRITES_PER_MIN', e.sb); assert.ok(lim > 0);
  for (let i = 0; i < lim; i++) assert.equal(e.post(pub()).ok, true);
  assert.deepEqual(e.post(pub()), { ok: false, error: 'busy' });
  assert.equal(e.post({ name: 'せいと', score: 300, caught: 10, difficulty: 'easy' }).ok, true);
});

test('F1 に別の見出しがあれば上書きせずエラーにする', () => {
  const rows = SEED.map((r) => r.slice()); rows[0][5] = 'メモ';
  const e = makeEnv(MRG, rows); const n = e.sheet.rows.length;
  const r = e.post(pub()); assert.equal(r.ok, false); assert.match(r.error, /F1 に別の見出し/);
  assert.equal(e.sheet.rows[0][5], 'メモ'); assert.equal(e.sheet.rows.length, n);
});

test('管理用：公開版の行だけを一覧／削除し、既存・本体の行には触れない（バックアップ付き）', () => {
  const e = makeEnv(MRG, SEED);
  e.post({ name: 'せいと', score: 300, caught: 10, difficulty: 'easy' });
  e.post(pub({ name: 'かいA' })); e.post(pub({ name: 'かいB', score: 900, caught: 15 }));
  const legacy = e.sheet.rows.filter((r) => r[5] !== 'public').map((r) => JSON.stringify(r));
  e.sb.listPublicRows(); assert.match(e.logs.join('\n'), /公開版の記録: 2件/);
  e.sb.deletePublicRowsAfterReview();
  assert.deepEqual(e.sheet.rows.filter((r) => r[5] !== 'public').map((r) => JSON.stringify(r)), legacy);
  assert.equal(e.sheet.rows.filter((r) => r[5] === 'public').length, 0);
  assert.ok(e.ss.sheets.some((s) => /^ranking_backup_/.test(s.name)), 'バックアップのシート');
  assert.ok(e.ss.sheets.find((s) => /^ranking_backup_/.test(s.name)).rows.filter((r) => r[5] === 'public').length === 2, 'バックアップに削除前の公開版2件');
});

test('GAS の抽出（tools/list-public-records.cjs）と整合する', () => {
  const e = makeEnv(MRG, SEED); e.post(pub({ name: 'かいA' })); e.post({ name: 'せいと', score: 300, caught: 10, difficulty: 'easy' });
  const { pick } = require('../tools/list-public-records.cjs');
  assert.deepEqual(pick(JSON.parse(e.get())).map((r) => r.name), ['かいA']);
});
