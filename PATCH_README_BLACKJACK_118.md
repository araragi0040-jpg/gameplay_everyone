# 4U GAMES v001.18 差し替え案内

1. ZIP内の各ファイルをGitHubで同名のファイルへ追加・上書きしてください。
2. 特に `src/games/blackjack.js`、`src/games/blackjack-solo.js`、`src/main.js`、`firebase.rules.json` の更新が重要です。
3. **Firebase Realtime Databaseのルールを必ず更新し、「公開」してください。** ALL-IN専用値（-1）と残高マイナスでの通常ベットを許可します。
4. Commit → Vercel反映 → PCとスマホのリロード → 新ルームで実機確認。
5. 元の `src/config.js` は変更不要です。パッチには含めていません。

詳細は `README_BLACKJACK_118.md` を参照してください。
