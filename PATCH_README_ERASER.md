# 4U GAMES v001.9｜GitHub差し替え版

元データ：会話内で確認した `gameplay_everyone-ogiri-v001.8.zip`。

## 追加ファイル
- `src/games/eraser.js`（ゲーム画面）
- `src/games/eraser-engine.js`（物理・勝敗ロジック）
- `src/games/eraser-store.js`（ゲーム専用Firebase保存処理）
- `src/eraser-controller.js`（PC・スマホ同期）
- `eraser.css`（専用UI）
- `README_ERASER.md`（説明書）
- `TEST_REPORT_ERASER.md`（テスト結果）
- `INTEGRATION_REQUEST_ERASER.md`（共同開発の差分）

## 既存ファイルからの変更箇所
- `src/games/index.js`：ゲーム一覧に `eraserGame` を追加
- `src/main.js`：初期化、ゲーム開始・再戦、固定画面、ドラッグイベント、人数・スキップ操作を追加
- `index.html`：`eraser.css`を読み込み、JS・CSSのキャッシュバージョンを更新
- `firebase.rules.json`：既存の権限を残したまま、消しゴム専用の3ノードを追加

### 安全な反映
1. 既存のGitHubの状態をバックアップする。
2. 最新ソースにこのZIPの差分をマージする。別開発者が共通ファイルを書き換えている場合は**全面上書きしない**。
3. `src/config.js`を変更しない。
4. FirebaseのRealtime Databaseルールを `firebase.rules.json` へ更新して公開する。
5. デプロイ後、新しいルームでPC1台とスマホ2台から開始し、3〜4人へ増やす。

**注意：** Firebaseルールの反映を忘れると、参加者の準備完了と発射が保存できません。
