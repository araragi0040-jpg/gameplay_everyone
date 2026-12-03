# 4U GAMES v001.19｜ブラックジャック隠しALL-INの端末差修正

## 症状と原因

v001.18 の隠しALL-IN（BET画面のボタン以外を5回タップ）は、`src/main.js` と `src/games/blackjack-solo.js` で `click` を受信し、`src/games/blackjack.js` の `createBlackjackSecretTapHandler()` でカウントしていました。

非ボタン領域から親要素への `click` イベントの伝播は、端末・ブラウザの組み合わせによって一貫しない場合があります。特にiOS Safari／一部のアプリ内ブラウザでは、ボタンでない領域へのタップから委譲先まで `click` が届かないことがあります。このコード構成が端末差の原因になりうるため修正しました（実機で当該不具合を直接再現したわけではありません）。

## 修正内容

- `pointerup` を第一候補とし、未対応環境は `touchend`、マウス／旧環境は `click` にフォールバック。
- `pointerdown`／`touchstart` と組み合わせ、スワイプ・長押し・マルチタッチを除外。
- 同じ物理タップから発生する `pointerup`・`touchend`・合成`click` の二重カウントを防止。
- BET操作ボタン・リンク・入力欄などはカウント対象外。
- 端末ごとではなく試合／ラウンド／参加者単位でタップカウントを初期化。
- マルチプレイとシングルプレイに同一のタップ判定処理を適用。
- カウントに関係するUIの状態と、隠しALL-INの賭け金・−1億のペナルティー・通常ベットの仕様は変更なし。
- ブラウザが修正版を読み込めるよう、関連HTMLとJSモジュールのキャッシュバージョンを更新。

## 変更ファイル

- `src/games/blackjack.js`：タッチ／ポインター／クリック判定、誤検知対策。
- `src/main.js`：マルチプレイのイベント登録。
- `src/games/blackjack-solo.js`：シングルプレイのイベント登録。
- `src/games/blackjack.css`：iOSタップ領域の操作性を改善。
- `src/games/index.js`, `src/solo.js`, `index.html`, `solo.html`：キャッシュを更新。
- `tests/test-blackjack-allin-mobile-v119.mjs`：モバイル端末のイベント順の模擬テスト。
- `tests/test_blackjack_allin_touch_v119.py`：Chromiumのタッチ操作によるブラウザテスト。

## 反映手順

1. GitHub の現行コードをバックアップ。
2. `4u-games-blackjack-v001.19-patch.zip` を解凍し、GitHubで同じ階層へ追加・上書き。
3. Commitし、Vercelのデプロイ完了後にPC・スマホでページを開き直す。
4. 新しいルームでブラックジャックを開始し、スマホのBET画面の緑背景や「PLACE YOUR BET」など**ボタン以外**を5回タップ。
5. 5回目に「ALL-IN!」となるかを確認。ベットが確定したら、通常の自動配札・結果発表まで確認。
6. 必要なら `/solo.html` でも同様に検証する。

**Firebase Realtime Databaseルールの変更は不要**です。v001.18のルールが既に公開されている必要があります。`src/config.js` も変更不要です。

## テスト済み

- `node tests/test-blackjack-allin-mobile-v119.mjs`：マウス・pointer/touch併用・touchのみ・ボタン除外・スワイプ除外・ラウンド切替・重複送信なし：PASS。
- `python tests/test_blackjack_allin_touch_v119.py`：320×568／390×844のChromiumモバイルタッチで5回目に発動：PASS。
- `python tests/test_blackjack_v118_browser.py`：実際のシングルプレイ、2ラウンド・再戦・スクロールなし：PASS。
- 既存ブラックジャックの10ラウンド進行、シークレットBET／借金BET、他ゲームのユニットテスト：PASS。

**未検証**：ユーザー所有の全機種、実際のiOS Safari、Firebaseに接続した本番の複数端末環境。これらは公開後に確認してください。
