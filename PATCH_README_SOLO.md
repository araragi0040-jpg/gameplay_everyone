# v001.11 差し替え用パッチ

**更新ファイル・新規ファイル**：`index.html`、`src/main.js`、`solo.html`（追加）、`solo.css`（追加）、`src/solo.js`（追加）、`README_SOLO.md`、`PATCH_README_SOLO.md`、`GAME_INTEGRATION_PROMPT.md`。

そのままGitHubのリポジトリルートへ配置してください。階層を変えないでください。

- `src/config.js` はパッチに含めていません。既存のFirebase設定を必ず維持してください。
- `firebase.rules.json`、`src/store.js`、既存の6ゲーム本体コード、テトリス、消しゴムの物理演算コードは変更していません。
- `solo.html` はオフライン練習用で、公開時にFirebaseへ通信しません。
- 本番のルーム側に問題がある場合、1台モードで正常でも通信障害の解決にはなりません。

更新後、トップページか `/solo.html` をスマホで開いてください。
