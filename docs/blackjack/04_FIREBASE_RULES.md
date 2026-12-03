# 4. Firebaseルール追加案

完成版ZIPの `firebase.rules.json` には以下のルールを統合済みです。
差し替えPATCHを使う場合は既存ルールを消さずに追加してください。

## rooms/<room> 配下

### blackjackReady
各参加者は自分の準備完了だけを書き込める。
ゲームIDがblackjack、phaseがplaying、現在matchと一致するときのみ許可。

### blackjackBets
各参加者は自分のベットだけを書き込める。
- stage = betting
- 現在roundと一致
- 10 / 50 / 100 / 200 のいずれか
- 所持チップ以下

### blackjackActions
各参加者は「自分が現在ターンのとき」だけ操作要求を書き込める。
- hit / stand / double / split のみ
- currentUid = auth.uid
- currentHand一致
- turnToken一致
- 同一round一致

## blackjackPrivate/<room>
`.read` / `.write` ともに、そのroomの `meta.hostUid` と `auth.uid` が一致するホストだけ許可。

これによりスマホ参加者からは以下を読めません。
- シューの並び
- 次に出るカード
- ディーラーの伏せ札

## 注意
Realtime Databaseルールを更新せずにコードだけデプロイすると、スマホ側の準備・ベット・操作、またはホストのprivate保存で `permission_denied` になります。
