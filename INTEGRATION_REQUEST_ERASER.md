# 4U GAMES／消しゴム飛ばし　統合変更一覧

ゲームID：`eraser_flick`、変更元：v001.8、完成版：v001.9。

ゲーム固有部分は `src/games/eraser*`、`src/eraser-controller.js`、`eraser.css` に閉じ込めた。

既存の共通ファイル変更は次の4ファイルのみ。

- `src/games/index.js`：`eraserGame`を`games`へ追加。
- `src/main.js`：`installEraserStore`と`createEraserController`を導入し、既存ルームの開始・再戦に `eraserSeats`/`phase=preparing`を付加。`eraser-count`、`eraser-skip`イベントとスマホのpointer操作を追加。既存Tetris／大喜利のイベント処理は保持。
- `index.html`：`eraser.css`を追加。
- `firebase.rules.json`：`rooms/$room`配下に`eraserReady`、`eraserShots`、`eraserSnapshots`の許可を追加。

新規のFirebase接続情報／独立認証／別ルーム作成は不要。`src/config.js`は変更しない。
他の開発者のブランチで共通ファイルが変更されていたら、機械的な上書きではなく変更箇所ごとにマージする。
