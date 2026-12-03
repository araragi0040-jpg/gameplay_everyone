# 4U GAMES v001.11｜スマホ1台でお試しプレイ対応

トップページの「**1台でお試しプレイ**」から、ルーム・PC・Firebase接続なしで6ゲームの練習ができます。
詳細は [`README_SOLO.md`](README_SOLO.md) を参照してください。

既存のゲームは v001.10 のままで、オンラインルームの処理は変更していません。

---

# 4U GAMES v001.10｜消しゴム飛ばし統合版

既存の4U GAMES v001.9を基に、新ゲーム「🧽 消しゴム飛ばし」を共通ルームへ追加したバージョンです。

- **飛距離と乱数調整の内容**：`README_POWER_TUNING.md`
- **新規ゲーム仕様・操作・更新手順**：`README_ERASER.md`
- **GitHub差し替えZIPのファイル一覧**：`PATCH_README_ERASER.md`
- **共同開発用・変更箇所の説明**：`INTEGRATION_REQUEST_ERASER.md`
- **テスト実施内容・未検証項目**：`TEST_REPORT_ERASER.md`
- **既存の大喜利の説明**：`README_OGIRI.md` / `README_OGIRI_SEND_FIX.md`

### 最重要
`firebase.rules.json`は**Firebase Console → Realtime Database → ルール**で公開する必要があります。GitHubにアップしただけでは、消しゴム操作の同期は動作しません。

既存の`src/config.js`は変更していません。差し替えZIPにも含めていません。
