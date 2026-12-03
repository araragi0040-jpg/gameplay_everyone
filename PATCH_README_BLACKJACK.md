# 4U GAMES v001.13｜ブラックジャック追加ファイル（GitHub差し替え用）

新規：
- `src/games/blackjack.js`
- `src/games/blackjack-data.js`
- `src/games/blackjack-store.js`
- `src/games/blackjack-solo.js`
- `src/games/blackjack.css`
- `docs/blackjack/` 内の資料
- `README_BLACKJACK_INTEGRATED.md`

変更：
- `src/games/index.js`（共通ゲーム一覧への登録）
- `src/main.js`（ゲーム開始・再戦・ホスト進行・アクション処理）
- `src/solo.js`（1台モードへの追加）
- `index.html` / `solo.html`（CSS読み込み）
- `solo.css`（1台モードのレイアウト）
- `firebase.rules.json`（ブラックジャック権限を追加）
- `README.md` / `GAME_INTEGRATION_PROMPT.md`

`src/config.js` の変更は不要です。**差し替えZIPに含めません。**

Firebase Realtime Databaseのルールには今回必ず `firebase.rules.json` を公開してください。
完全版ZIPに含まれる `src/config.js` は元プロジェクトに由来します。現行の設定済みファイルを維持するなら差し替え版をお使いください。

複数制作者が同時に `src/main.js` 等を変更している場合、差し替えではなくマージしてください。
