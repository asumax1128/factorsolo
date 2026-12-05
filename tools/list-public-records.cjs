#!/usr/bin/env node
// 荒らされたときの掃除用：ランキングの全記録から source = "public" のものだけを抽出して一覧にする（読み取りのみ。何も書き換えない）。
// 使い方:  node tools/list-public-records.cjs <ランキングGETのJSONファイル | https://…/exec>  [--json]
// 入力は本体と同じ形 { ok, allRecords:[{name,score,caught,difficulty,source?}] }。source のない記録（本体＝従来の記録）は対象外。
const fs = require('node:fs');
function pick(data) {
  const all = Array.isArray(data && data.allRecords) ? data.allRecords : [];
  return all.filter((r) => r && r.source === 'public');
}
async function load(arg) {
  if (/^https?:\/\//.test(arg)) { const res = await fetch(arg); return res.json(); }
  return JSON.parse(fs.readFileSync(arg, 'utf8'));
}
module.exports = { pick };
if (require.main === module) {
  const [arg, flag] = process.argv.slice(2);
  if (!arg) { console.error('使い方: node tools/list-public-records.cjs <JSONファイル|URL> [--json]'); process.exit(2); }
  load(arg).then((d) => {
    const total = Array.isArray(d.allRecords) ? d.allRecords.length : 0, pub = pick(d);
    if (flag === '--json') return console.log(JSON.stringify(pub, null, 1));
    console.log(`全${total}件のうち source=public は ${pub.length}件`);
    pub.forEach((r, i) => console.log(`${String(i + 1).padStart(3)}  ${r.difficulty.padEnd(6)} ${String(r.score).padStart(5)}点 ${String(r.caught).padStart(2)}問  ${r.name}`));
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
