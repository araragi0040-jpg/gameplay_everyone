# 4U GAMES v001.16｜ブラックジャック進行修正版（v001.15から更新）

- 最後のプレイヤーの操作終了後、ディーラーを自動処理して精算。
- Firebase通知が処理中に届いても、800ms間隔の補助チェックで停止状態から復帰。
- 追加カード取得中の通信エラーで再試行しても、同じカードを再利用し二重消費を防止。
- 画面にディーラー自動処理中・再試行ボタンを追加。
- HIT / STAND / DOUBLE / SPLIT、再戦、1台モード、他ゲームは維持。
- Firebaseルール変更なし。`src/config.js` は差し替え対象外。

## 反映方法

ZIP内のファイルを相対パスどおりGitHubの同名ファイルへ上書きし、Commit → Vercel反映。PC・スマホを再読み込みし、新しいルームでテストしてください。

**主な修正：** `src/games/blackjack.js`（自動進行処理）、`src/main.js`（復旧チェック）。`src/games/index.js`、`src/solo.js`、`src/games/blackjack-solo.js`、`index.html`、`solo.html` はモジュールのキャッシュ更新。

詳しくは `README_BLACKJACK_AUTODEAL_FIX.md` をご覧ください。
