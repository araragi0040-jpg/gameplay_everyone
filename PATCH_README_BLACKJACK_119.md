# 4U GAMES v001.19｜差し替え手順

このZIPは v001.18 を基に作成した**隠しALL-INタップ検知の互換性修正版**です。

1. ZIP内のファイルを、既存GitHubの**同じパス**へ上書き・追加する。
2. `src/games/blackjack.js`、`src/main.js`、`src/games/blackjack-solo.js`、`index.html`、`solo.html` を漏らさず反映する。
3. Commit→Vercel公開後、旧タブを閉じてPC・スマホで開き直す。
4. BET画面の**ボタン以外**を5回タップし、5回目でALL-INが確定するか試す。
5. Firebaseルールは v001.18 から変更なし。今回は更新不要。`src/config.js` はパッチに入れていません。

不具合の原因とテスト結果は `README_BLACKJACK_ALLIN_MOBILE_FIX.md` を参照。
