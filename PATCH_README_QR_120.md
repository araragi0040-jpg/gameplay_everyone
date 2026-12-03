# v001.19 → v001.20 差し替え

ZIPの中身をGitHubの同じ相対パスへ上書き・追加してください。既存の `src/config.js` は触らないでください。

- `src/qr-scanner.js`：新規、サイト内スキャナー（カメラ、QR解析、エラー対応）
- `src/main.js`：QR読取ボタン、参加画面への遷移
- `styles.css`：カメラ画面・スマホからの参加導線
- `index.html`：キャッシュ更新
- `README_QR_SCAN_120.md`：設定・検証説明

Firebase Databaseルール・ゲーム別ファイルは変更不要です。

注意：iOS/Safari用のQRデコード部分は`jsQR@1.4.0`をCDNから読み込みます。Wi-Fi/モバイル回線からCDNにアクセスできない場合はルーム番号入力で参加できます。
