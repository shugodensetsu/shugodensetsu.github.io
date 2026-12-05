# 集計サーバーのデプロイ結果

- 日時: 2026-12-05 12:22:35 (JST)
- コミット: 91ea3c9
- 準備: success / トークン: true
- wrangler: success
- データベース: success
- 表: success
- デプロイ: success
- パスワード: success skipped
- Stripe のキー: success
- 動作確認: success

## URL
https://sakego.shugodensetsu.workers.dev

## 0-check
```
トークンあり
```

## 1-install
```

added 38 packages in 6s
```

## 2-d1
```
D1 database "sakego" is ready
```

## 3-migrate
```

 ⛅️ wrangler 4.136.1
────────────────────
Resource location: remote 

✅ No migrations to apply!
```

## 4-secret
```

 ⛅️ wrangler 4.136.1 (update available 4.171.0)
───────────────────────────────────────────────
🌀 Creating the secret for the Worker "sakego"
✨ Success! Uploaded secret STATS_PASSWORD
```

## 4b-stripe
```

 ⛅️ wrangler 4.136.1 (update available 4.171.0)
───────────────────────────────────────────────
🌀 Creating the secret for the Worker "sakego"
✨ Success! Uploaded secret STRIPE_SECRET_KEY
```

## 4c-stripe-kind
```
Stripe のキー: 本番の制限付きキー
```

## 5-deploy
```

 ⛅️ wrangler 4.136.1 (update available 4.171.0)
───────────────────────────────────────────────
Total Upload: 136.79 KiB / gzip: 46.67 KiB
Your Worker has access to the following bindings:
Binding                 Resource            
env.ROOMS (Room)        Durable Object      
env.DB (sakego)         D1 Database         

Uploaded sakego (1.43 sec)
Deployed sakego triggers (0.44 sec)
  https://sakego.shugodensetsu.workers.dev
Current Version ID: e28ee004-b4d9-40bd-bda3-d24a0fc434b7
```

## 6-check
```
URL: https://sakego.shugodensetsu.workers.dev
集計ページ（ログイン前）: 401（401 なら正しい）
よそのサイトからの報告: 403（403 なら正しい）
壊れた報告: 400（400 なら正しい）
ホーム画面用の設定: 200（200 なら正しい）
支払いの API: 404（404 ならキーあり・503 ならキー未設定）
部屋の API: 404（404 なら正しい）
プレミアムなしで部屋を作る: 403（403 なら正しい）
ログインして集計ページを開く: できた（データベースもOK）
→ すべてOK（1 回目）
```
