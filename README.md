> **v001.22:** 🛠️ ちいさな修理工房（清掃・修理ゲーム）追加。`README_REPAIR_122.md` を参照。Firebaseルール更新が必要です。

# 4U GAMES v001.21 — おかたづけ大作戦 追加版

既存v001.20をベースに、棚の3つ揃えパズル「おかたづけ大作戦」を追加しました。**スマホ1台のシングルプレイ、PC＋スマホのマルチプレイ**に対応。地震・赤ちゃんのハプニング、同一初期配置、プレイヤー別棚のPC集約、同期後一斉スタートを実装しています。

- [新ゲームの仕様・テスト](README_SORT_121.md)
- [GitHub/Firebaseへの反映手順](PATCH_README_SORT_121.md)

---

# v001.20｜サイト内カメラで参加QRを読み取る

詳細：`README_QR_SCAN_120.md`。GitHub更新のみ、Firebaseルール変更不要。

## v001.19 ブラックジャック：スマホの隠しALL-INタップ判定改善

詳細：`README_BLACKJACK_ALLIN_MOBILE_FIX.md`。既存の機能・Firebaseルールは変更ありません。

# v001.18 更新情報

ブラックジャックの伏せ札表示・開始前ラウンド数・隠しALL-IN・マイナス残高対応は `README_BLACKJACK_118.md` を参照。**Firebaseルールの更新が必須です。**

# 4U GAMES v001.17｜ブラックジャック完全自動進行・観客モニター版

ブラックジャックは**PCでは観戦のみ**、スマホで準備・ベット・HIT等を操作する形式です。全員のベット確定後に自動配札し、ディーラーのプレイ・精算・約7秒後の次ラウンド開始まで自動化しました。PCのプレイヤー手札は1枚目だけ公開、合計値は表示します。ディーラーはカジュアルルール（バースト率約25%目安）です。

- [今回の更新内容・ルール・検証](README_BLACKJACK_AUTO_SPECTATOR.md)
- [GitHub差し替え案内](PATCH_README_BLACKJACK_AUTO_SPECTATOR.md)

---

# 4U GAMES v001.16｜ブラックジャック ディーラー自動進行版

この版はv001.15を基に、ブラックジャックのディーラー自動進行・通信中断からの復旧を追加しました。既存ゲームとシングルプレイ機能を維持しています。

- [今回の詳しい変更点・テスト結果](README_BLACKJACK_AUTODEAL_FIX.md)
- [差し替え用パッチ説明](PATCH_README_BLACKJACK_AUTODEAL.md)

# v001.15 ブラックジャック山札取得・配札修正版

詳しくは [`README_BLACKJACK_SHOE_FIX.md`](README_BLACKJACK_SHOE_FIX.md) を参照してください。

# 4U GAMES v001.14 — ブラックジャック マルチ配札修正

- `ブラックジャック`のPC配札ボタンが全員ベット待ちで無効になる問題を修正。
- 1人以上ベット済みなら配札可能、未ベット者は当該ラウンド見送り。未ベットの名前も表示。
- Firebase配札／ディーラー処理のエラー表示と再試行を追加。
- 詳細：`README_BLACKJACK_DEAL_FIX.md`。
- **v001.13のFirebaseルールのままでOK。** `src/config.js`に変更なし。

---

# 4U GAMES v001.13｜ブラックジャック統合版

添付のブラックジャックv001を、既存の4U GAMES v001.12へ統合しました。マルチプレイと1台お試しプレイは**同じカード画面とルール**を利用します。詳細は [`README_BLACKJACK_INTEGRATED.md`](README_BLACKJACK_INTEGRATED.md) をご覧ください。

**重要**：今回ブラックジャック用のFirebase権限が追加されています。GitHubの更新だけでは反映されないため、Firebase ConsoleのRealtime Databaseルールも公開してください。接続設定済みの`src/config.js`は上書き不要です。

---

# 4U GAMES v001.12｜消しゴム飛ばし表示統一

シングルプレイの消しゴム飛ばしを、マルチプレイと同じスマホ画面・キャンバス描画へ統一しました。詳しくは [`README_ERASER_UI_UNIFIED.md`](README_ERASER_UI_UNIFIED.md) を参照してください。Firebaseルールの変更は不要です。

---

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
