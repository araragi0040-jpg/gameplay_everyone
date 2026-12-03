# 5. 動作確認結果・未確認事項

## 実施済み
### 構文
`node --check` で以下を確認。
- `src/games/blackjack-data.js`
- `src/games/blackjack-store.js`
- `src/games/blackjack.js`
- 変更後 `src/main.js`
- 変更後 `src/games/index.js`

### FirebaseルールJSON
`python -m json.tool firebase.rules.json` でJSON構文確認済み。

### ルール計算テスト
`node tests/test-blackjack.mjs`
- 6デッキ = 312枚
- 52種類 × 各6枚
- Aの1/11計算
- BUST
- Natural Blackjack
- Split後21はNatural扱いしない
- 同一ランクSPLIT判定
- BLACKJACK 3:2
- PUSH
- WIN / LOSE
- Dealer bust

結果：OK

### ゲーム進行テスト
`node tests/test-blackjack-flow.mjs`
2人参加を模擬して以下を確認。
- 試合初期化
- private shoe生成
- 2人のready
- betting移行
- 50 / 100チップのベット
- 配札
- ベット分のチップ控除
- 各プレイヤーSTAND
- Dealer処理
- 精算
- 伏せ札公開
- 次ラウンド移行

結果：OK

## 設計上対応済み
- 同じ操作IDのカード取得はprivate draw logで冪等化
- スマホ操作要求は1件処理中なら次要求を拒否
- dealer hole cardはprivate保存
- ホスト再読込後もprivate dealer handから進行可能
- 切断中の現在プレイヤーをホストがSTAND扱いでスキップ可能
- 再接続時は公開hand/chips/current turnから画面復元

## 実機で未確認
以下はFirebase/Vercelの本番環境で確認が必要。
- 実スマホ2〜8台同時接続
- iPhone Safari / Android Chromeの100dvh表示
- Firebase Security Rulesの実権限テスト
- 回線切断→復帰
- 8人時のPC表示密度
- Vercel本番キャッシュ
- 長時間プレイ時の通信量

## 推奨受け入れテスト
1. 2人で1試合開始
2. 片方でHIT、片方でSTAND
3. DOUBLE確認
4. 同ランクが出たラウンドでSPLIT確認
5. スマホ1台を自分のターン中に再読み込み
6. スマホ1台を切断し、PCのSTAND扱いで進める
7. 10ラウンド完走
8. 「もう1回」で1,000チップ・新シューに戻ることを確認
