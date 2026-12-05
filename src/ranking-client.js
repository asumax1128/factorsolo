/* ランキング書き込みの検証と送信（公開版専用）。
   ブラウザでは window.FxsRanking、Node（テスト）では module.exports。
   ゲームの得点計算（src/app.jsx の LEVEL_POINTS・DIFFICULTY_CONFIG・attemptMatch 内）から導いた
   「理論上の最大値」を上限にする。値を変えたらテスト（tests/ranking-client.test.cjs）が app.jsx と照合して落ちる。 */
(function (root) {
  'use strict';
  var SOURCE = 'public';
  var NAME_MAX = 10;                 // 本体の名前入力と同じ（maxLength 10）
  var COOLDOWN_MS = 30000;           // 同一端末：30秒に1回まで
  var LAST_KEY = 'fxs_last_submit_at';
  var CLEAR_COUNT = { easy: 15, normal: 30, hard: 50 };   // DIFFICULTY_CONFIG.clearCount
  var LEVEL_POINTS = { 1: 10, 2: 12, 3: 14, 4: 16, 5: 18, 6: 20, 7: 30, 8: 40, 9: 50 };
  var REVERSE_POINTS = 50;           // REVERSE_STAGE_POINTS
  var MAX_OVERFLOW = 25;             // 体力100%超過の最大加点＝Perfect の回復量 25
  var CLEAR_BONUS_PER_Q = 15;        // クリア時 round(問数×15 − 経過秒数)。経過0秒でも問数×15 が上限
  var FIXED_PHASE_Q = 27;            // 1〜27問目は 3問ごとに Lv1→9 固定。28問目以降は抽選（最大50点）

  /* n 問正解した時点で取り得る得点の理論上の最大値。
     q 問目（0始まり）の得点 = round(基本点 × (1 + 0.1×q)) ＋ 体力超過 ≤ 25（全問ノーミス・全問Perfectの場合）。
     クリア（n = clearCount）のときだけ ＋ n×15。 */
  function maxScore(difficulty, caught) {
    var N = CLEAR_COUNT[difficulty];
    if (!N || !Number.isInteger(caught) || caught < 0 || caught > N) return -1;
    var s = 0;
    for (var q = 0; q < caught; q++) {
      var base = q < FIXED_PHASE_Q ? LEVEL_POINTS[Math.min(9, Math.floor(q / 3) + 1)] : Math.max(REVERSE_POINTS, LEVEL_POINTS[9]);
      s += Math.round(base * (1 + q * 0.1)) + MAX_OVERFLOW;
    }
    if (caught === N) s += caught * CLEAR_BONUS_PER_Q;
    return s;
  }

  var FORBIDDEN_NAME = new RegExp('[<>&"\'\\u0000-\\u001F\\u007F-\\u009F\\u2028\\u2029]');
  function validateName(raw) {
    if (typeof raw !== 'string') return { ok: false, reason: 'なまえが文字ではありません' };
    var name = raw.trim();
    if (!name) return { ok: false, reason: 'なまえを入れてください' };
    if (Array.from(name).length > NAME_MAX) return { ok: false, reason: 'なまえは' + NAME_MAX + '文字までです' };
    if (FORBIDDEN_NAME.test(name)) return { ok: false, reason: '使えない文字（< > & " \' など）が入っています' };
    return { ok: true, name: name };
  }

  function validateEntry(e) {
    if (!e || typeof e !== 'object') return { ok: false, reason: '記録の形式が正しくありません' };
    if (typeof e.score !== 'number' || !Number.isFinite(e.score) || !Number.isInteger(e.score)) return { ok: false, reason: '得点が数値ではありません' };
    if (typeof e.caught !== 'number' || !Number.isInteger(e.caught)) return { ok: false, reason: '正解数が数値ではありません' };
    if (typeof e.difficulty !== 'string' || !Object.prototype.hasOwnProperty.call(CLEAR_COUNT, e.difficulty)) return { ok: false, reason: '難易度が正しくありません' };
    if (e.score <= 0) return { ok: false, reason: '得点が0以下のため登録できません' };
    var max = maxScore(e.difficulty, e.caught);
    if (max < 0) return { ok: false, reason: '正解数が範囲外です' };
    if (e.score > max) return { ok: false, reason: '得点がゲームの上限を超えているため登録できません' };
    return { ok: true };
  }

  function fail(code, message) { var err = new Error(message); err.code = code; return err; }

  /* storage: localStorage 互換（getItem/setItem）。now: ミリ秒。 */
  function cooldownLeft(storage, now) {
    var last = 0;
    try { last = Number(storage && storage.getItem(LAST_KEY)) || 0; } catch (e) { last = 0; }
    if (!last || last > now + 60000) return 0;   // 未記録、または端末の時計を戻した形跡は制限しない
    return Math.max(0, COOLDOWN_MS - (now - last));
  }

  /* 検証 → 連投制限 → 送信。失敗は Error（.code: DISABLED / INVALID / RATE_LIMIT / NETWORK / SERVER）。 */
  async function submit(entry, opts) {
    opts = opts || {};
    var enabled = opts.enabled, url = opts.url, fetchImpl = opts.fetch || (root.fetch && root.fetch.bind(root));
    var storage = opts.storage || (function () { try { return root.localStorage; } catch (e) { return null; } })();
    var now = typeof opts.now === 'number' ? opts.now : Date.now();
    if (enabled !== true) throw fail('DISABLED', 'いま、ランキングへの登録はお休み中です（ゲームはそのまま遊べます）');
    if (!url) throw fail('DISABLED', 'ランキングの接続先が設定されていません');
    var nm = validateName(entry && entry.name);
    if (!nm.ok) throw fail('INVALID', nm.reason);
    var v = validateEntry(entry);
    if (!v.ok) throw fail('INVALID', v.reason);
    var left = cooldownLeft(storage, now);
    if (left > 0) throw fail('RATE_LIMIT', '続けての登録はできません。あと' + Math.ceil(left / 1000) + '秒待ってね');
    try { storage && storage.setItem(LAST_KEY, String(now)); } catch (e) { /* 保存できない端末では端末側の制限を諦める */ }
    // 渡されたオブジェクトをそのまま送らず、決まった項目だけで作り直す
    var body = { name: nm.name, score: entry.score, caught: entry.caught, difficulty: entry.difficulty, source: SOURCE };
    var res;
    try {
      res = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
    } catch (e) { throw fail('NETWORK', 'ランキングのサーバーに接続できません'); }
    var data;
    try { data = await res.json(); } catch (e) { throw fail('SERVER', 'サーバーの返事が読み取れません'); }
    if (!res.ok || (data && data.ok === false)) {
      const er = String((data && data.error) || '');
      if (er === 'closed') throw fail('DISABLED', 'いま、ランキングへの登録はお休み中です（ゲームはそのまま遊べます）');
      if (er === 'busy') throw fail('SERVER', 'いま混み合っています。少し待ってからもう一度ためしてね');
      if (/^invalid /.test(er)) throw fail('INVALID', '登録できない内容でした（' + er.slice(8) + '）');
      throw fail('SERVER', 'サーバーエラー');
    }
    return data;
  }

  var api = { SOURCE: SOURCE, NAME_MAX: NAME_MAX, COOLDOWN_MS: COOLDOWN_MS, LAST_KEY: LAST_KEY, CLEAR_COUNT: CLEAR_COUNT, LEVEL_POINTS: LEVEL_POINTS, maxScore: maxScore, validateName: validateName, validateEntry: validateEntry, cooldownLeft: cooldownLeft, submit: submit };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.FxsRanking = api;
})(typeof window !== 'undefined' ? window : globalThis);
