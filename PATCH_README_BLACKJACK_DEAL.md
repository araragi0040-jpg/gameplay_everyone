# v001.14 差し替え版

**既存の4U GAMES v001.13に適用してください。**

更新ファイル：
- `src/games/blackjack.js` — 配札条件、未ベット者見送り、エラー表示／再試行
- `src/games/blackjack.css` — エラー表示
- `src/games/index.js` — ブラックジャック読み込み更新
- `src/games/blackjack-solo.js` — ブラックジャック読み込み更新
- `src/main.js` — 読み込み更新／表示バージョン
- `src/solo.js` — 読み込み更新
- `index.html` / `solo.html` — キャッシュ対策
- `README_BLACKJACK_DEAL_FIX.md` / `PATCH_README_BLACKJACK_DEAL.md`

既存ゲームの処理・`src/config.js`・`firebase.rules.json`は**変更していません**。

1. GitHubのバックアップを取る。
2. ZIPの中身を同じパスで上書き。
3. CommitしてVercelに反映。
4. 新ルームを作り、ベットが1人/全員のときの配札を確認。
5. Firebaseルールがv001.13時点の`blackjackPrivate`などを含んでいるか確認（未反映なら公開が必要）。

具体的なテスト手順やエラー解説は `README_BLACKJACK_DEAL_FIX.md` を参照。
