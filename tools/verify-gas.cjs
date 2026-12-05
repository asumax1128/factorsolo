// 実機の GAS を確認する。使い方:
//   node tools/verify-gas.cjs <テスト用URL> --write     … 書き込み系も含む（テスト用コピー専用）
//   node tools/verify-gas.cjs <URL> --read-only          … 読み取りのみ（本番の確認用）
// 本番URL（config.js の RANKING_ENDPOINT_URL）に --write は付けられない。
const fs = require('node:fs');
const url = process.argv[2], write = process.argv.includes('--write');
if (!url || !/^https:\/\/script\.google\.com\//.test(url)) { console.error('URL を指定してください'); process.exit(2); }
const prod = (fs.readFileSync(__dirname + '/../config.js', 'utf8').match(/RANKING_ENDPOINT_URL = '([^']+)'/) || [])[1];
if (write && url === prod) { console.error('本番URLへの書き込みは禁止です'); process.exit(2); }
const get = async () => (await fetch(url, { redirect: 'follow' })).json();
const post = async (o) => (await fetch(url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(o) })).json();
const res = []; const ck = (n, ok, d) => { res.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? ' … ' + d : '')); };
(async () => {
  const g0 = await get();
  ck('読み取りが ok:true で返る', g0.ok === true && Array.isArray(g0.allRecords) && g0.rankingByDifficulty, 'allRecords ' + g0.allRecords.length + '件');
  const legacy0 = JSON.stringify(g0.allRecords.filter((r) => !r.source));
  ck('既存レコードに source が付かない（公開版以外）', g0.allRecords.filter((r) => !r.source).every((r) => !('source' in r)));
  if (write) {
    const tag = 'vt' + String(Date.now()).slice(-6);
    const p = { name: tag, score: 400, caught: 12, difficulty: 'easy', source: 'public' };
    ck('(a) 公開版の登録が通る', (await post(p)).ok === true);
    const g1 = await get(); const mine = g1.allRecords.find((r) => r.name === tag);
    ck('(a) source:public が保存・返却される', !!mine && mine.source === 'public' && mine.score === 400, JSON.stringify(mine));
    const n1 = g1.allRecords.length;
    for (const [lbl, o] of [['上限超え', { score: 99999 }], ['タグ文字', { name: '<b>' }], ['長すぎる名前', { name: '12345678901' }], ['難易度不正', { difficulty: 'x' }], ['捕獲数超過', { caught: 99 }]]) {
      const r = await post({ ...p, name: tag + 'x', ...o }); ck('(b) 異常値を拒否: ' + lbl, r.ok === false, JSON.stringify(r));
    }
    ck('(b) 拒否した分は行が増えない', (await get()).allRecords.length === n1);
    const t2 = tag + 'L'; ck('(c) 従来形式（source なし）の登録が通る', (await post({ name: t2, score: 300, caught: 10, difficulty: 'easy' })).ok === true);
    const g2 = await get(); const L = g2.allRecords.find((r) => r.name === t2);
    ck('(c) 従来形式のレコードに source が付かない', !!L && !('source' in L));
    const legacy2 = JSON.stringify(g2.allRecords.filter((r) => !r.source && r.name !== t2));
    ck('(d) 既存レコードの表示が不変', legacy2 === legacy0);
    console.log('※ テスト用コピーに書いた行: ' + tag + ' / ' + t2 + '（テスト用コピー側で削除してよい）');
  } else console.log('（--read-only: 書き込み系は未実施）');
  const bad = res.filter((x) => !x).length; console.log(bad ? 'FAIL ' + bad + '件' : '全項目 PASS'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
