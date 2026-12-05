/**
 * 【提案・未適用】Google Apps Script（ソロランキングのウェブアプリ）側に入れる検証と掃除の案。
 *
 * 重要：本体のソロランキングは Firebase ではなく、この GAS とスプレッドシートに保存されている。
 *       そのため仕様書にあった「Firebase ルール側の検証」はソロランキングには当てはまらず、
 *       同じ検証をサーバー側で行える場所は GAS だけになる。
 * 注意：既存の GAS のコード（doGet / doPost / シートの列構成）はこのリポジトリにも本体にも無く、
 *       私は見ていない。以下は「足す部品」の案で、列構成に合わせた調整と、管理人による適用・動作確認が必要。
 *       この案は自動でデプロイされない。本体の生徒向けランキングに影響するため、必ずテスト用コピーで試してから。
 */

// ---- 1) サーバー側の緊急停止（公開版からの書き込みだけを止める） -------------------------------
// クライアント側の PUBLIC_RANKING_WRITE_ENABLED（config.js）と二重の止め弁。false にして「新しいデプロイ」で反映。
const PUBLIC_WRITE_ENABLED = true;

// ---- 2) 公開版の記録の検証（ゲームの得点計算から導いた理論上の最大値。クライアント側 src/ranking-client.js と同じ） ----
const CLEAR_COUNT = { easy: 15, normal: 30, hard: 50 };
const LEVEL_POINTS = { 1: 10, 2: 12, 3: 14, 4: 16, 5: 18, 6: 20, 7: 30, 8: 40, 9: 50 };

function maxScore_(difficulty, caught) {
  const N = CLEAR_COUNT[difficulty];
  if (!N || caught !== Math.floor(caught) || caught < 0 || caught > N) return -1;
  let s = 0;
  for (let q = 0; q < caught; q++) {
    const base = q < 27 ? LEVEL_POINTS[Math.min(9, Math.floor(q / 3) + 1)] : 50;
    s += Math.round(base * (1 + q * 0.1)) + 25;     // 25 = 体力超過の最大加点（Perfect の回復量）
  }
  if (caught === N) s += caught * 15;               // クリア時のタイムボーナスの上限（経過0秒）
  return s;
}

function validatePublicRecord_(rec) {
  if (typeof rec.name !== 'string') return '名前が不正';
  const name = rec.name.trim();
  if (!name || Array.from(name).length > 10) return '名前の長さが不正';
  if (/[<>&"'\u0000-\u001F\u007F-\u009F  ]/.test(name)) return '名前に使えない文字';
  if (typeof rec.score !== 'number' || !isFinite(rec.score) || rec.score !== Math.floor(rec.score) || rec.score <= 0) return '得点が不正';
  if (typeof rec.caught !== 'number') return '正解数が不正';
  if (typeof rec.difficulty !== 'string' || !CLEAR_COUNT.hasOwnProperty(rec.difficulty)) return '難易度が不正';
  const max = maxScore_(rec.difficulty, rec.caught);
  if (max < 0 || rec.score > max) return '得点が上限を超えている';
  return null;
}

// 端末を特定できないため、サーバー側は「公開版全体で1分あたり30件まで」の総量制限にする（荒らしの一括投入への歯止め）。
function publicWriteBudgetLeft_() {
  const cache = CacheService.getScriptCache(), key = 'public_writes_' + Math.floor(Date.now() / 60000);
  const n = Number(cache.get(key) || 0);
  if (n >= 30) return false;
  cache.put(key, String(n + 1), 120);
  return true;
}

/**
 * 既存の doPost の中、レコードを解釈した直後（シートに書く前）に入れる想定：
 *
 *   const rec = JSON.parse(e.postData.contents);
 *   if (rec.source === 'public') {
 *     if (!PUBLIC_WRITE_ENABLED) return jsonOut_({ ok: false, error: 'closed' });
 *     const why = validatePublicRecord_(rec);
 *     if (why) return jsonOut_({ ok: false, error: why });
 *     if (!publicWriteBudgetLeft_()) return jsonOut_({ ok: false, error: 'busy' });
 *   }
 *   // …既存の処理。ただし source を 'source' 列に保存する：sheet.appendRow([...既存の列..., rec.source === 'public' ? 'public' : '']);
 *
 * source を持たない従来の投稿（本体）は、これまでと同じ処理のまま（検証を足さない）。
 * 読み取り（doGet）は変更不要：allRecords に source 列を足して返してもよいし、返さなくても本体・公開版とも表示は変わらない。
 */

// ---- 3) シートに source 列を足す（既存の列・行は一切変更しない。末尾に見出しを足すだけ） ----------
function ensureSourceColumn_(sheet) {
  const lastCol = Math.max(1, sheet.getLastColumn());
  const header = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  let idx = header.indexOf('source');
  if (idx < 0) { sheet.getRange(1, lastCol + 1).setValue('source'); idx = lastCol; }
  return idx + 1; // 1始まりの列番号
}

// ---- 4) 掃除用：source = public の行だけを一覧／削除（手動実行。まず list を実行して中身を確認してから delete） ----
function listPublicRows() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];   // ← 実際のシートに合わせる
  const col = ensureSourceColumn_(sheet), last = sheet.getLastRow();
  const rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues();
  rows.forEach((r, i) => { if (r[col - 1] === 'public') Logger.log('行' + (i + 2) + ': ' + JSON.stringify(r)); });
}
function deletePublicRowsAfterReview() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];   // ← 実際のシートに合わせる
  const col = ensureSourceColumn_(sheet);
  for (let row = sheet.getLastRow(); row >= 2; row--) {                 // 下から消す（行番号がずれない）
    if (sheet.getRange(row, col).getValue() === 'public') sheet.deleteRow(row);
  }
}
