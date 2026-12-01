# 4U GAMES v001.7｜GitHub更新手順

1. GitHubの現在のデータをバックアップ。
2. `gameplay_everyone-ogiri-v001.7-patch.zip`を展開し、含まれているファイルを既存リポジトリの同名パスに上書きします。
3. `src/config.js`は触りません。差し替えZIPには含めていません。
4. GitHubにCommit、Vercelのデプロイ完了を確認します。
5. Firebaseコンソール → Realtime Database → ルールへ、同梱の`firebase.rules.json`を**全体ごと貼り付け**して「公開」を押します。既存のテトリス用ルールを消さないこと。
6. PCとスマホで新しいルームを作成。「語り場 大喜利」を選択して開始します。

**ファイルをZIPのままGitHubに置かないこと。** 展開後、リポジトリ直下が `index.html` / `styles.css` / `ogiri.css` / `src/` の構成になるようにしてください。

詳細は `README_OGIRI.md` を参照してください。
