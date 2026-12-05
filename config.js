/* ============================================================
   FACTOR × FACTOR ソロ（公開版）— 運用設定（ここだけを書き換える）
   ------------------------------------------------------------
   ・PUBLIC_RANKING_WRITE_ENABLED を false にして公開し直すと、
     この公開版からの「ランキングへの書き込み」だけが止まる
     （ゲーム・ランキングの閲覧は続く）。緊急停止用。
   ・RANKING_ENDPOINT_URL は本体（factorfactor）のソロランキングと
     同じ Google Apps Script のウェブアプリURL（本体の index.html の
     GAS_ENDPOINT_URL と同じ値）。ほかのサーバー（Firebase 等）には接続しない。
   ============================================================ */
const PUBLIC_RANKING_WRITE_ENABLED = true;
const RANKING_ENDPOINT_URL = 'https://script.google.com/macros/s/AKfycbxBTNMeHmGLBKj88W6rFbmBaoMxyQNXvbsAAO9C4xZlhnVH268hizriZ2YIRJNfPmAZ/exec';
