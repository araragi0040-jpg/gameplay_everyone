# v001.6 差し替え手順

**差し替えZIPの中身だけ**をGitHubの同じファイルパスに上書きしてください。

変更ファイル：
- `src/battle-controller.js` — iframeとFirebaseの初期化／開始の確認・安全な再送
- `src/store.js` — 匿名認証をブラウザタブごとのセッションに切り替え
- `src/games/tetris/retro_block_puzzle_v005_battle.html` — `initialized`/`started`応答、重複指示の無害化
- `src/games/tetris-battle.js` — 端末のキャッシュ更新用バージョン付与
- `src/main.js` — バージョン表示
- `index.html` — メイン画面のキャッシュ更新
- `README.md` / `PATCH_README.md` / `GAME_INTEGRATION_PROMPT.md`

重要：
1. **設定済みの `src/config.js` は上書きしないでください。** 差し替えZIPには含めません。
2. Firebaseルールはv001.5と同一です。v001.5のルールが公開済みなら変更不要。未反映なら完全版の`firebase.rules.json`を確認してください。
3. Vercel反映後はPC・スマホの古いタブを閉じ、新しいルームでテストしてください。
4. 接続テストは1対1 → 2対1 → 2対2 → 4人個人戦の順番がおすすめです。
5. 開始を待つPC画面に誰が準備中か表示されます。スマホに赤字のエラーがあれば、その文言も確認してください。

注意：Firebase実機テストは行っていません。使用中のFirebaseルールや各端末固有のネットワーク環境は、このZIPから確認できません。
