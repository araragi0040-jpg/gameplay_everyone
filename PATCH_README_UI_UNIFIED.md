# 4U GAMES v001.12 差し替えファイル一覧

GitHub上の同名パスへ追加／上書きしてください。

- `solo.html` — マルチの消しゴム用CSSを読み込む
- `solo.css` — 1台用の独自盤面UIを廃止、共通UIに合わせる
- `src/solo.js` — 1台モードで `eraserGame.player(...)` と共通描画を使用
- `src/games/eraser-renderer.js` — 新規、マルチと1台モードで共有するキャンバス描画
- `src/eraser-controller.js` — マルチの描画を共通関数に置換（同じ描画内容）
- `src/main.js` — マルチ側の更新ファイル読み込み用キャッシュ変更
- `index.html` — メインスクリプトの更新用キャッシュ変更
- `README_SOLO.md` / `README_ERASER_UI_UNIFIED.md` / `PATCH_README_UI_UNIFIED.md` — 説明

`src/config.js` と `firebase.rules.json` は変更なし。パッチに含めません。

新規ファイル `src/games/eraser-renderer.js` を必ず追加してください。これが欠けるとマルチもシングルも起動できません。
