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
const SHEET_NAME = 'ranking';
const MAX_RETURN_PER_DIFFICULTY = 20; // 難易度ごとに返す順位の数
const MAX_NAME_LEN = 10;              // 名前の最大文字数
const MAX_SCORE = 99999;              // これを超えるスコアは不正とみなして拒否

// 「みんなのランキング3」の集計対象期間。次の期間になったらここだけ書き換える。
const PERIOD_START_STR = '2026/08/01 00:00:00';
const PERIOD_END_STR = '2026/08/31 23:59:59';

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
