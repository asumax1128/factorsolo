# factorfactor-solo — FACTOR×FACTOR solo（公開版）

X で紹介するための公開版。**ソロモードだけ**を入れ、ランキングだけを生徒向け本体
（`asumax1128/factorfactor`）と共有する。リポジトリ名は `factorfactor-solo`、タイトル表記は「FACTOR×FACTOR solo」（管理人決定）。

- 元にした本体：`asumax1128/factorfactor` の main（コミット `d884be7`、Ver.6.45）。本体には一切変更を加えていない。
- オンライン対戦・協力ボス（週替わりボス）・学びの部屋・アカウント／ログイン・プロフィール・称号は、無効化ではなくコードごと削除。
- **Firebase には一切接続しない**（SDK も接続情報も入れていない）。通信先は、ランキングの GAS（Google Apps Script）だけ。

## 重要：本体のソロランキングは Firebase ではなく GAS

仕様書は「同じ Firebase プロジェクトのランキング」を前提にしていたが、本体のソロランキングは
`index.html` の `GAS_ENDPOINT_URL`（Google Apps Script ＋スプレッドシート）に保存されている。
このため「接続情報の引き継ぎ」は GAS の URL（`config.js`）、「サーバー側の検証」は Firebase ルールではなく
GAS 側の提案（`admin/gas-side-proposal.gs`）になっている。詳細は納品報告を参照。

## 運用

| やりたいこと | どうする |
|---|---|
| **緊急停止**（公開版からの書き込みだけ止める） | `config.js` の `PUBLIC_RANKING_WRITE_ENABLED` を `false` にして公開し直す。ゲーム・ランキング閲覧は続く。`config.js` が読めない場合も書き込みは止まる（安全側）。 |
| 接続先の変更 | `config.js` の `RANKING_ENDPOINT_URL` |
| `source=public` の記録だけ抽出 | `node tools/list-public-records.cjs <GETのJSON または URL>`（読み取りのみ） |
| 公開版の記録だけ削除 | `admin/gas-side-proposal.gs` の `listPublicRows` → 確認 → `deletePublicRowsAfterReview`（GAS 側。管理人が適用） |

## ランキングへの書き込み（`src/ranking-client.js`）

- 送る項目：`name, score, caught, difficulty, source:"public"`（決まった項目だけで作り直して送る）。
- スコア：整数のみ。`caught` は 0〜クリア問数。上限は `maxScore(難易度, 正解数)`＝ゲームの得点計算から導いた理論上の最大値
  （全問Perfect・ノーミス・経過0秒。導出は `tests/ranking-client.test.cjs` が `src/app.jsx` の定義と照合）。
- 名前：前後の空白を除き 1〜10 文字。`< > & " '` と制御文字（U+0000–001F, 007F–009F, 2028/2029）は不可。
- 連投：同一端末は30秒に1回（`localStorage` の `fxs_last_submit_at`）。
- 通信は「ランキングを開いたとき（取得）」と「登録するとき」だけ。常時接続・自動更新なし。
- 保存キーは本体と同じドメインでも混ざらないよう `fxs_` で始まる（本体は `fxf_`）。

## 開発

```
npm install
npm run build        # dist/ を作る（公開物）
npm run test:unit    # 検証ロジックの単体試験
CHROMIUM_PATH=/path/to/chromium npm run test:browser   # 模擬GASでのブラウザ試験（本番GASにはつながない）
```

`src/app.jsx` は本体の `index.html` のソロ部分を切り出して編集したもの。`src/solo-help.jsx` / `solo-summary.jsx` は
本体の `next-help-ui.jsx` / `next-battle-result-ui.jsx` / `result-shell.jsx` からソロに必要な部分だけを残したもの。

## 既存レコードの扱い

ランキングには、現在のゲームの理論上限を超える既存レコードが3件ある（以前の点数仕様による正規の記録。管理人確認済み）。
削除も修正もしない。検証（クライアント・GAS 側の提案とも）は **`source = "public"` の新規書き込みにだけ**効かせ、
既存レコードと従来（source なし）の投稿には一切影響させない。読み取り側は上限による絞り込みをしない。
