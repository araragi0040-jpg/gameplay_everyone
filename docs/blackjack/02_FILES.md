# 2. 追加・変更ファイル一覧

## 新規ゲームファイル
- `src/games/blackjack.js`
  - PC/スマホ画面
  - ゲーム進行
  - 配札、HIT、STAND、DOUBLE、SPLIT
  - ディーラー処理、精算、ランキング
  - ホスト側の操作要求処理
- `src/games/blackjack-store.js`
  - 既存storeへブラックジャック専用Firebase/Demoメソッドを追加
  - 2つ目のFirebase Appは作成しない
- `src/games/blackjack-data.js`
  - カード、6デッキ生成、シャッフル、手札計算、配当計算
- `src/games/blackjack.css`
  - PCカジノテーブルUI
  - スマホ1画面UI（100dvh）

## 新規テスト
- `tests/test-blackjack.mjs`
- `tests/test-blackjack-flow.mjs`

## 共通ファイル側の変更
- `src/games/index.js`
  - `blackjackGame` importとgames配列への追加
- `src/main.js`
  - `installBlackjackStore()` の登録
  - ブラックジャック開始/再戦時の初期状態作成
  - ブラックジャック専用スマホ1画面表示
  - ブラックジャック操作のルーティング
  - ホストの操作要求処理 `syncHost()` 呼び出し
  - 強制終了時にブラックジャックをfinalへ移行
- `index.html`
  - `src/games/blackjack.css` の読み込み
  - 更新キャッシュ回避のquery version更新
- `firebase.rules.json`
  - `blackjackReady`
  - `blackjackBets`
  - `blackjackActions`
  - `blackjackPrivate`
  のルールを追加

既存ゲーム本体の `tap.js / vote.js / ogiri.js / tetris.js / tetris-battle.js` は変更していません。
