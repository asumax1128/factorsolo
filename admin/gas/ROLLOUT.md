# GAS v9（ソロ公開版対応）本番反映の手順書

対象：ランキング用 GAS（現行 v8）。`Code.current.gs` が現行（受け取ったそのまま）、`Code.merged.gs` が v9（現行へ**追加のみ**）。

**重要：管理人の最終確認が出るまで、本番の GAS のデプロイ・本番への試験書き込みは行わない。**
Node 上の模擬環境（`npm run test:unit`）では次を確認済み。ただしこれは実機の代わりではないので、手順 A のテスト用コピーで必ず実機確認する。

- 既存データの doGet は v8 と完全に同一（理論上限を超える古い 3 件もそのまま返る）
- 本体からの登録（source なし）は v8 と同じ応答・同じ 5 列の行
- 公開版（`source:"public"`）の登録だけ検証され、F 列に `public` が入る／異常値は弾かれる
- 緊急停止（`PUBLIC_WRITE_ENABLED=false`）・1 分あたりの総量制限・名前セルの書式なし化・公開版行のみの削除（バックアップ付き）

検証が効くのは `source === "public"` の**新規書き込みだけ**。既存レコードと本体の登録は検証対象外。

## A. テスト用コピーで確認（本番に触れない）

1. 本番のスプレッドシートを「コピーを作成」→ 名前を「ranking-TEST」などにする（本番とは別ファイル）。
2. コピー側の「拡張機能 → Apps Script」を開き、`Code.merged.gs` の全文を貼り付けて保存。
3. 関数 `setupSourceColumn` を 1 回実行（権限の承認が出たら承認）。F1 に `source` が入る。
4. 「デプロイ → 新しいデプロイ → ウェブアプリ」。実行：自分／アクセス：全員。**発行された URL はテスト用**（本番 URL とは別）。
5. 確認：`node tools/verify-gas.cjs "$TEST_URL" --write` で下記 (a)〜(d) を自動確認できる。手で行う場合は次の curl（注意：`-X POST` を付けると、リダイレクト先へ POST し直して「Page Not Found」になる。`-d` だけにすること。応答の JSON は、書き込みが成功しても表示されない場合がある）：

   ```
   # (a) source が保存される → {"ok":true}、シートの F 列が public
   curl -sL -d "$TEST_URL" -H 'Content-Type: text/plain' -d '{"name":"てすと","score":400,"caught":12,"difficulty":"easy","source":"public"}'
   # (b) 異常値が弾かれる → {"ok":false,"error":"invalid score"}（行は増えない）
   curl -sL -d "$TEST_URL" -H 'Content-Type: text/plain' -d '{"name":"てすと","score":99999,"caught":12,"difficulty":"easy","source":"public"}'
   curl -sL -d "$TEST_URL" -H 'Content-Type: text/plain' -d '{"name":"<b>","score":100,"caught":3,"difficulty":"easy","source":"public"}'
   # (c) 従来の登録（source なし）は今まで通り → {"ok":true}、F 列は空
   curl -sL -d "$TEST_URL" -H 'Content-Type: text/plain' -d '{"name":"ほんたい","score":300,"caught":10,"difficulty":"easy"}'
   # (d) 読み取りで既存レコードの表示が変わらない（source が付くのは公開版の行だけ）
   curl -sL "$TEST_URL"
   ```
6. 比較：コピー元（本番）と TEST の `allRecords` で、既存行（source なし）が同じ内容で返ること。
7. 緊急停止：コード先頭の `PUBLIC_WRITE_ENABLED` を `false` にして新バージョンを出し、(a) が `{"ok":false,"error":"closed"}`、(c) は `{"ok":true}` のままであること。確認後 `true` に戻す。
8. 公開版クライアント（`config.js` の `RANKING_ENDPOINT_URL`）を TEST の URL にして実際にプレイし、登録・ランキング表示を確認（本番の URL に戻すのを忘れない）。

チェックリスト：□ source が F 列に保存 □ 異常値 3 種が弾かれる □ 従来登録が変わらない □ 既存行の表示が不変 □ 停止スイッチが効く

## B. 本番へ反映（管理人の最終確認後）

1. 本番スプレッドシートのシート `ranking` を丸ごと複製して退避（バックアップ）。
2. 本番の Apps Script に `Code.merged.gs` を貼り付けて保存（現行コードは `Code.current.gs` として手元に保管）。
3. `setupSourceColumn` を 1 回実行（F1 に `source`）。F1 に別の見出しがあると止まる（上書きしない）。
4. 「デプロイを管理 → ✏ 編集 → バージョン：新バージョン → デプロイ」。**URL は変わらない**。アクセス「全員」のままか確認。
5. 反映直後の確認：本番の読み取り（`curl -sL "$PROD_URL"`）が従来通り表示されること。本体アプリのランキング画面も目視。
6. 公開版を公開する（`config.js` の URL が本番 URL であること）。

## C. 戻し方

- 公開版だけ止める：`PUBLIC_WRITE_ENABLED = false` → 新バージョン（サーバー側）、または `config.js` の `PUBLIC_RANKING_WRITE_ENABLED = false` を再ビルド（クライアント側）。読み取りと本体の登録は動き続ける。
- v8 に戻す：「デプロイを管理 → バージョン：以前のバージョン（v8）を選んで → デプロイ」。F 列は残っても害はない（v8 は F 列を読まない）。
- 公開版の記録を消す：`listPublicRows` で確認 → `deletePublicRowsAfterReview`（バックアップシートを作り、F 列が `public` の行だけ削除）。

## 注意

- 本番で実行していないこと：デプロイ、本番への書き込み。現行の本番データは読み取り（GET）のみ。
- 公開版は端末を特定できないため、サーバー側の総量制限は公開版全体で 1 分あたり 60 件（`PUBLIC_MAX_WRITES_PER_MIN`）。
- 理論上限は `maxScore_` に実装（クライアントと同値。両者は `tests/gas-merged.test.cjs` で一致を検証）。ゲームの得点式を変えたら両方を直す。
