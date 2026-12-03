# 3. 共通システム側に必要な変更内容

## 推奨方法A：完成版ZIPを使用
`4U_GAMES_v0018_blackjack_v001_integrated.zip` は、受領したv001.8ソースへ必要変更を適用済み。
既存の `src/config.js` を含むため、実際に使っている最新版との競合がないか確認してからGitへ統合する。

## 推奨方法B：差し替えPATCHを使用
安全に並行開発へ統合する場合はこちら。

1. `src/games/` に以下4ファイルを追加
   - `blackjack.js`
   - `blackjack-store.js`
   - `blackjack-data.js`
   - `blackjack.css`
2. `integration/blackjack-v001.patch` の共通ファイル差分を確認して適用
3. Firebaseルールへ `04_FIREBASE_RULES.md` の内容を追加
4. Vercelへデプロイ
5. PCで新規ルーム作成 → ブラックジャック選択 → スマホ2台以上で同期確認

## 共通側で必要になるポイント
### `src/games/index.js`
```js
import {blackjackGame} from './blackjack.js';
```
を追加し、`games` 配列へ `blackjackGame` を追加。

### `src/main.js`
- `installBlackjackStore(store, storeMode)` を初期化時に1回実行
- ゲーム開始/再戦時、`blackjackGame.createMatch(room, nextRound)` を `meta.blackjack` に設定
- `blackjack-*` 操作を `blackjackGame.onAction()` へ渡す
- ホスト画面のroom更新後、`blackjackGame.syncHost()` を呼ぶ
- スマホではブラックジャック中だけ専用1画面レイアウトを使う

### `index.html`
```html
<link rel="stylesheet" href="./src/games/blackjack.css?v=001" />
```
を追加。

## Firebase保存先
### 公開（既存room内）
- `rooms/<room>/blackjack`
  - 進行状態、チップ、公開手札、現在ターン、ディーラー公開札
- `rooms/<room>/blackjackReady/<match>/<uid>`
  - 端末同期完了
- `rooms/<room>/blackjackBets/<match_round>/<uid>`
  - ベット
- `rooms/<room>/blackjackActions/<match_round>/<uid>`
  - HIT等の操作要求

### 非公開（ホストのみ）
- `blackjackPrivate/<room>/shoe`
- `blackjackPrivate/<room>/position`
- `blackjackPrivate/<room>/dealerHand`
- `blackjackPrivate/<room>/draws`

`draws` は操作ID単位の配札ログ。通信再送時に同じカードを二重消費しないための冪等性データ。

## 既存ゲームへの影響
既存ゲームファイルは変更しない。
ブラックジャック専用処理は `gameId === 'blackjack'` または `blackjack-*` prefixで限定している。
