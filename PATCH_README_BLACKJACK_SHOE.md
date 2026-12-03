# 4U GAMES v001.15｜差し替え用パッチ

v001.14からv001.15への差分です。

変更箇所：
- `src/games/blackjack-store.js` — Firebaseの山札取得トランザクションの初期 `null` 対応・二重配札防止
- `src/games/blackjack.js` — マッチ検証・HIT/DOUBLE/SPLIT/ディーラーに共通適用・再試行ボタンで実際に配札
- `src/main.js` — 最新の山札処理読み込み（キャッシュ対策）
- `src/games/index.js` — 最新のブラックジャックモジュール読み込み
- `src/games/blackjack-solo.js`、`src/solo.js`、`index.html`、`solo.html` — 読み込みURL更新
- `README_BLACKJACK_SHOE_FIX.md` — 更新手順・テスト結果
- `tests/test-blackjack-firebase-cold-cache-v115.mjs` — 再現テスト

**Firebaseルールの変更不要。既存のsrc/config.jsは維持。**

ZIPを解凍してGitHubの同じパスへ反映、Commit後にVercelへデプロイし、新しいルームで確認してください。
