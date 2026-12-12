# 4U GAMES v001.21 — おかたづけ大作戦（Shelf Sort）

## 追加概要

既存 4U GAMES v001.20 に「おかたづけ大作戦」を追加した統合版です。以前のブラックジャック、消しゴム飛ばし、大喜利、テトリス、投票、連打、サイト内QR参加は維持しています。

* **3つ同じマークが1つの棚に揃うと消える**。全部消せばクリア。
* スマホは **商品をタップ → 別の棚の空きマスをタップ**して移動。商品から空きマスへのドラッグ操作も可能です。
* ハプニングありの場合、一定の手数ごとに **地震（残っている商品の大幅シャッフル）**と**赤ちゃんのいたずら（数個の位置入替）**が交互に起こります。品物は失われず、3個ずつの組は維持されます。
* 「整理し直す」は一局につき2回。残っている商品を再配置できます。
* 「やさしい」= 6種類18個・棚9個、「ふつう」= 9種類27個・棚12個。地震・赤ちゃんのON/OFFも選択可。
* 操作した回数、クリアタイム、残り個数、進捗を画面に表示します。

## シングルプレイ

`/solo.html` → **おかたづけ大作戦**。PC、ルーム、Firebase不要。同じゲーム本体・棚描画・タップ/ドラッグ操作を使用。難易度、ハプニング、再挑戦を1台から操作できます。記録は永続化しません。

## マルチプレイ

1. PCの4U GAMESからルームを作成。
2. スマホでQR/ルーム番号から参加。
3. PCのゲーム一覧から「おかたづけ大作戦」を選択し、難易度とハプニングを選ぶ。
4. PCの「このゲームを開始」を押す。
5. 各スマホが初期盤面をFirebaseに送信するまでPCは**同期準備中**。全員の準備が揃った時点で自動的に**プレイ開始**。
6. 全員、同じ初期配置・同じルールで個別の棚を片付けます。動きやハプニングは各スマホごとに進みます。
7. PCは全員の棚、残り数、移動数、進捗と最速クリア順をリアルタイム表示。全員クリア後は自動で結果画面へ移ります。

現行は1〜8人の参加者を出場対象にします。開始後の途中参加は観戦扱いです。ホストのブラウザはゲーム中開いたままにしてください。

## Firebase / 保存形式

新しい認証・Firebaseアプリは作らず、既存 `src/store.js` を再利用します。ルーム下にゲーム固有のデータを追加します。

```text
rooms/{room}/meta
  gameId: shelf_sort
  phase: preparing -> playing -> results
  round: number
  sortSeats: [uid, ...]
  sortSeed: number
  sortMode: easy | normal
  sortChaos: boolean
  startedAt: number
rooms/{room}/sortBoards/{round}/{uid}
  version, seed, mode, chaos
  board: ["ABC", "---", ...]  # 1棚3文字：'-'は空き
  total, cleared, moves, events, nextEventAt
  startedAt, elapsedMs, phase, rescues, seq
  lastEvent, lastCleared
```

Firebase RTDBでは各参加者は**自身の `sortBoards/{round}/{uid}` のみ書き込み**ます。ホストはこれらを読み取り、準備完了と結果画面への移行を担当します。利用する `firebase.rules.json` は **v001.21同梱版をFirebaseコンソールで公開必須**です。既存エントリを維持して `sortBoards` の権限を追加しています。

## 構成

| ファイル | 用途 |
| --- | --- |
| `src/games/sort-engine.js` | 共通盤面ロジック、決定論的生成、地震・赤ちゃん、勝敗判定 |
| `src/games/sort-ui.js` | マルチ・シングル共通の棚画面／PCの縮小版 |
| `src/games/sort-session.js` | 共通のタップ/ドラッグ操作、操作中の更新と表示 |
| `src/games/sort.js` | 共通ゲーム一覧・ホスト画面・プレイヤー画面 |
| `src/games/sort-store.js` | 既存storeへのFirebase保存・デモ保存拡張 |
| `src/games/sort-solo.js` | 同じUIを使う単独プレイアダプター |
| `src/games/sort.css` | 棚、商品、地震演出、レスポンシブUI |
| `src/sort-controller.js` | マルチの保存直列化、画面維持、全員準備・クリア判定 |

## テスト

- `node tests/test-sort-engine.mjs`: 200通りの問題生成・クリア、イベント、救済、順位
- `node tests/test-sort-sync.mjs`: 複数人の独立した初期盤面保存
- `python tests/test-sort-browser.py`: 小さいスマホの画面、シングル/マルチのUI共通化、ボタン
- `python tests/test-sort-multi.py`: 保存・復元・PC集約・全員クリア後の自動結果表示
- 旧ゲーム（大喜利・消しゴム飛ばし・ブラックジャック・QR）のJavaScript回帰テスト通過

**未実施：** 公開Firebaseを用いた異なる実スマホの同時接続、およびiPhone Safari実機タッチ。公開後にPC＋スマホ2台以上で確認してください。

## 設計上の注意

既存の Goods Sort / Triple Match 系に見られる「同じものを3つ棚に置いて消す」遊び方を参考にした独自実装です。既存ゲームの画像やソースコードを転用していません。Firebase保存はイベント用の簡易対戦記録であり、チート防止を保証する競技向けサーバー検証ではありません。ブラウザやネットワークを閉じた際に、未送信の最後の一手が失われる可能性があります。
