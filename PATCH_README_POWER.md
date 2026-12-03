# v001.9 → v001.10 差し替え版

差し替えZIPのコードはv001.9を基準にしています。別の開発者が共通ファイルを更新した場合は、GitHubで単純上書きせず差分をマージしてください。

- `src/games/eraser-engine.js`：最大パワー・ランダム補正・高速衝突処理の改修
- `src/games/eraser.js`：画面説明の更新・キャッシュ更新
- `src/eraser-controller.js`、`src/games/index.js`、`src/main.js`、`index.html`：ブラウザの古いモジュールを使わないためのバージョン更新（ゲーム制御・Firebase通信ロジックの変更なし）
- `README_POWER_TUNING.md`：新しい飛ばし方と検証結果

`src/config.js` は**上書きしないでください**。Firebaseルールは今回は変更不要です。
