/* ============================================================
   FACTOR × FACTOR ネットランキングAPI (v8)
   v7からの変更点: 想定外のデータが1行でもあると全体が落ちていたのを修正。
     - 日時セルが「文字列」や空欄でも落ちないようにした
     - doGet全体をtry-catchで包み、エラー時もJSONで返すようにした
       (今まではエラー時にHTMLのエラーページが返り、ゲーム側が
        「読み込みに失敗しました」になっていた)

   「みんなのランキング3」は 2026-08-01 〜 2026-08-31 のプレイのみを集計。
   「みんなの総得点ランキング」は今まで通り全期間の全データを対象にする。
   スプレッドシートのデータは一切削除しない。

   Apps Scriptの既存コードを全部消して、これに丸ごと貼り替える。
   貼り替えたら必ず再デプロイすること！
     「デプロイ」→「デプロイを管理」→ 鉛筆アイコン
     → バージョン「新バージョン」→「デプロイ」
   ※「新しいデプロイ」を選ぶとURLが変わってしまうので選ばないこと。
   ※アクセスできるユーザーは必ず「全員」にすること。
     ここが「Googleアカウントを持つ全員」等になっていると、
     ゲームから読み込めず「読み込みに失敗しました」になる。
   ============================================================ */

/* ============================================================
   v9（公開版 FACTOR×FACTOR solo 対応）— v8 に次の変更だけを加えた版
     1) シートの F列に「source」を追加。公開版からの登録だけ 'public' が入る。
        本体（生徒向け）からの登録・既存の全レコードは F列が空のまま（＝従来どおり）。
     2) 公開版（source === 'public'）の登録にだけ、サーバー側の検証を追加：
        得点の上限（ゲームの得点計算から導いた理論上の最大値）、名前、難易度、緊急停止、公開版全体の総量制限。
        source のない登録（本体）は v8 とまったく同じ処理で、検証は一切追加していない。
     3) doGet：記録に source が入っているものだけ、レコードに source を付けて返す。
        source のない既存レコードの返り値は v8 と同一（項目も順序も変えない）。
     4) 管理用：公開版の記録だけを一覧／削除する関数（手動実行）。
   適用手順・確認項目は admin/gas/ROLLOUT.md を参照。
   ============================================================ */
const SHEET_NAME = 'ranking';
const MAX_RETURN_PER_DIFFICULTY = 20; // 難易度ごとに返す順位の数
const MAX_NAME_LEN = 10;              // 名前の最大文字数
const MAX_SCORE = 99999;              // これを超えるスコアは不正とみなして拒否

// 「みんなのランキング3」の集計対象期間。次の期間になったらここだけ書き換える。
const PERIOD_START_STR = '2026/08/01 00:00:00';
const PERIOD_END_STR = '2026/08/31 23:59:59';

// ---- v9：公開版（source = 'public'）向けの設定 ----
// サーバー側の緊急停止。false にして「新バージョン」でデプロイすると、公開版からの書き込みだけが止まる
// （本体の登録と、すべての読み取りには影響しない）。
const PUBLIC_WRITE_ENABLED = true;
const SOURCE_COL = 6;                 // F列：source（A日時 B名前 C得点 D捕獲数 E難易度 F source）
const PUBLIC_MAX_WRITES_PER_MIN = 60; // 公開版全体の書き込み総量（端末を特定できないため全体で制限）
const CLEAR_COUNT = { easy: 15, normal: 30, hard: 50 };                          // 難易度ごとのクリア問数
const LEVEL_POINTS = { 1: 10, 2: 12, 3: 14, 4: 16, 5: 18, 6: 20, 7: 30, 8: 40, 9: 50 }; // レベル別の基本点

// 並び順: スコアの高い順 → 同点なら捕獲数(組数)の多い方が上位
function compareEntries_(a, b) {
  return (b.score - a.score) || (b.caught - a.caught);
}

// 同じ名前は一番良い1件だけ残す(並び替え済みの配列を渡すこと)
function dedupeByName_(sortedRows) {
  const seen = {};
  const out = [];
  sortedRows.forEach(function(r) {
    const key = String(r.name).trim();
    if (seen[key]) return;
    seen[key] = true;
    out.push(r);
  });
  return out;
}

// セルの値をDateに変換する。Dateならそのまま、文字列や数値でも頑張って読む。
// 読めなければ null を返す(落とさない)。
function toDate_(v) {
  if (v instanceof Date && !isNaN(v.getTime())) return v;
  if (v === '' || v === null || v === undefined) return null;
  try {
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  } catch (e) {
    return null;
  }
}

function doGet(e) {
  try {
    const periodStart = new Date(PERIOD_START_STR);
    const periodEnd = new Date(PERIOD_END_STR);
    const values = getSheet_().getDataRange().getValues(); // 1行目はヘッダ
    const byDiff = { hard: [], normal: [], easy: [] };
    const allRecords = [];

    for (var i = 1; i < values.length; i++) {
      var r = values[i];
      var score = Number(r[2]);
      var caught = Number(r[3]);
      if (!isFinite(score) || score <= 0) continue;
      if (!isFinite(caught)) caught = 0;

      var entry = {
        name: String(r[1]),
        score: score,
        caught: caught,
        difficulty: String(r[4]),
      };
      // v9：source が入っている行だけ source を付ける（空の既存行の返り値は v8 と同一）
      var src = String(r[SOURCE_COL - 1] === undefined || r[SOURCE_COL - 1] === null ? '' : r[SOURCE_COL - 1]);
      if (src) entry.source = src;

      // 総得点ランキング用: 期間を絞らず全プレイを入れる
      allRecords.push(entry);

      // みんなのランキング3用: 期間内のプレイだけを対象にする
      var playedAt = toDate_(r[0]);
      if (!playedAt) continue;                       // 日時が読めない行は期間集計から除外
      if (playedAt < periodStart) continue;
      if (playedAt > periodEnd) continue;
      var list = byDiff[entry.difficulty] || byDiff.normal;
      list.push(entry);
    }

    Object.keys(byDiff).forEach(function(k) {
      byDiff[k].sort(compareEntries_);
      byDiff[k] = dedupeByName_(byDiff[k]).slice(0, MAX_RETURN_PER_DIFFICULTY);
    });

    return json_({ ok: true, rankingByDifficulty: byDiff, allRecords: allRecords });
  } catch (err) {
    // エラーが起きてもHTMLではなくJSONで返す。ゲーム側に理由が表示される。
    return json_({ ok: false, error: 'doGet: ' + String(err) });
  }
}

// スコア登録（シートには今まで通り全プレイの記録が追記される）
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.tryLock(5000);
  try {
    const data = JSON.parse(e.postData.contents);
    // v9：公開版からの登録だけを別処理にする。source のない登録（本体）は、この下の v8 のままの処理に進む。
    if (data && data.source === 'public') return handlePublicPost_(data);
    const name = String(data.name || 'プレイヤー').slice(0, MAX_NAME_LEN);
    const score = Math.round(Number(data.score));
    const caught = Math.round(Number(data.caught));
    const difficulty = ['easy', 'normal', 'hard'].indexOf(data.difficulty) >= 0
      ? data.difficulty : 'normal';

    if (!isFinite(score) || score <= 0 || score > MAX_SCORE) {
      return json_({ ok: false, error: 'invalid score' });
    }
    if (!isFinite(caught) || caught < 0 || caught > 9999) {
      return json_({ ok: false, error: 'invalid caught' });
    }

    getSheet_().appendRow([new Date(), name, score, caught, difficulty]);
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/* ------------------------------------------------------------
   v9：公開版の登録（source === 'public'）。doPost のロック内から呼ばれる。
   v8 の寛容な丸め込み（不正な難易度を normal にするなど）はせず、条件に合わなければ拒否する。
   ------------------------------------------------------------ */
function handlePublicPost_(data) {
  if (!PUBLIC_WRITE_ENABLED) return json_({ ok: false, error: 'closed' });
  const why = validatePublicRecord_(data);
  if (why) return json_({ ok: false, error: 'invalid ' + why });
  if (!publicWriteBudgetLeft_()) return json_({ ok: false, error: 'busy' });
  const sheet = getSheet_();
  ensureSourceColumn_(sheet);
  const row = sheet.getLastRow() + 1;
  // 名前の列は「書式なしテキスト」にしてから書く（先頭が = + - @ の名前が数式として解釈されないように）
  sheet.getRange(row, 2).setNumberFormat('@');
  sheet.getRange(row, 1, 1, SOURCE_COL).setValues([[new Date(), data.name.trim(), data.score, data.caught, data.difficulty, 'public']]);
  return json_({ ok: true });
}

// ゲームの得点計算（index.html の attemptMatch）から導いた、n 問正解した時点の理論上の最大得点。
//   1問ごと = round(基本点 × (1 + 0.1×連続正解数)) ＋ 体力超過の加点（最大25＝Perfect の回復量）。
//   基本点は 1〜27問目が Lv1→9（3問ごと）、28問目以降は最大50。クリア時のみ ＋ 問数×15（タイムボーナスの上限）。
function maxScore_(difficulty, caught) {
  const N = CLEAR_COUNT.hasOwnProperty(difficulty) ? CLEAR_COUNT[difficulty] : 0;
  if (!N || typeof caught !== 'number' || caught !== Math.floor(caught) || caught < 0 || caught > N) return -1;
  var s = 0;
  for (var q = 0; q < caught; q++) {
    var base = q < 27 ? LEVEL_POINTS[Math.min(9, Math.floor(q / 3) + 1)] : 50;
    s += Math.round(base * (1 + q * 0.1)) + 25;
  }
  if (caught === N) s += caught * 15;
  return s;
}

// 問題なければ null、あれば理由（name / score / caught / difficulty）を返す
function validatePublicRecord_(rec) {
  if (typeof rec.name !== 'string') return 'name';
  const name = rec.name.trim();
  if (!name || Array.from(name).length > MAX_NAME_LEN) return 'name';
  if (/[<>&"'\u0000-\u001F\u007F-\u009F\u2028\u2029]/.test(name)) return 'name';
  if (typeof rec.difficulty !== 'string' || !CLEAR_COUNT.hasOwnProperty(rec.difficulty)) return 'difficulty';
  if (typeof rec.caught !== 'number' || !isFinite(rec.caught) || rec.caught !== Math.floor(rec.caught)) return 'caught';
  const max = maxScore_(rec.difficulty, rec.caught);
  if (max < 0) return 'caught';
  if (typeof rec.score !== 'number' || !isFinite(rec.score) || rec.score !== Math.floor(rec.score) || rec.score <= 0 || rec.score > max) return 'score';
  return null;
}

// 公開版全体で 1分あたり PUBLIC_MAX_WRITES_PER_MIN 件まで（doPost のロック内で呼ぶので数え落としはない）
function publicWriteBudgetLeft_() {
  const cache = CacheService.getScriptCache();
  const key = 'public_writes_' + Math.floor(Date.now() / 60000);
  const n = Number(cache.get(key) || 0);
  if (n >= PUBLIC_MAX_WRITES_PER_MIN) return false;
  cache.put(key, String(n + 1), 120);
  return true;
}

// F1 が空なら「source」の見出しを書く。すでに別の見出しが入っていたら何も上書きせず止める。
function ensureSourceColumn_(sheet) {
  const head = sheet.getRange(1, SOURCE_COL).getValue();
  if (head === 'source') return;
  if (head !== '' && head !== null) throw new Error('F1 に別の見出しがあるため source 列を作れません: ' + head);
  sheet.getRange(1, SOURCE_COL).setValue('source');
}

// シートを取得（なければヘッダ付きで自動作成）
function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(['日時', 'なまえ', 'スコア', '捕獲数', '難易度']);
  }
  return sheet;
}

// JSON形式で返すための共通処理
function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ------------------------------------------------------------
   v9 管理用（手動実行）。Apps Script の画面で関数を選んで「実行」する。
   ------------------------------------------------------------ */
// 最初に1回だけ実行：F1 に「source」の見出しを足す（既存の列・行は一切変更しない）
function setupSourceColumn() {
  ensureSourceColumn_(getSheet_());
  Logger.log('F1 = source を確認しました');
}

// 公開版（F列が public）の記録だけを一覧にする（読み取りのみ。まずこれで中身を確認する）
function listPublicRows() {
  const sheet = getSheet_();
  const last = sheet.getLastRow();
  var n = 0;
  if (last >= 2) {
    sheet.getRange(2, 1, last - 1, SOURCE_COL).getValues().forEach(function(r, i) {
      if (r[SOURCE_COL - 1] === 'public') { n++; Logger.log('行' + (i + 2) + ': ' + JSON.stringify(r)); }
    });
  }
  Logger.log('公開版の記録: ' + n + '件 / 全' + Math.max(0, last - 1) + '件');
}

// 公開版（F列が public）の行だけを削除する。F列が空の行（本体・既存の記録）は絶対に触らない。
// 削除前に同じスプレッドシート内へバックアップのシートを作る。listPublicRows で確認してから実行すること。
function deletePublicRowsAfterReview() {
  const sheet = getSheet_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const stamp = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyyMMdd_HHmmss');
  sheet.copyTo(ss).setName('ranking_backup_' + stamp);
  var deleted = 0;
  for (var row = sheet.getLastRow(); row >= 2; row--) {          // 下から消す（行番号がずれない）
    if (sheet.getRange(row, SOURCE_COL).getValue() === 'public') { sheet.deleteRow(row); deleted++; }
  }
  Logger.log('削除: ' + deleted + '件（バックアップ: ranking_backup_' + stamp + '）');
}

/* ------------------------------------------------------------
   動作確認用。Apps Scriptの画面で関数「testDoGet」を選んで実行し、
   「実行ログ」を見ると、何件取れているか・エラーが出ていないかが分かる。
   ------------------------------------------------------------ */
function testDoGet() {
  const out = JSON.parse(doGet({}).getContent());
  if (!out.ok) {
    Logger.log('エラー: ' + out.error);
    return;
  }
  Logger.log('全プレイ記録: ' + out.allRecords.length + '件');
  Logger.log('期間内 ハード: ' + out.rankingByDifficulty.hard.length + '人');
  Logger.log('期間内 ノーマル: ' + out.rankingByDifficulty.normal.length + '人');
  Logger.log('期間内 イージー: ' + out.rankingByDifficulty.easy.length + '人');
}
