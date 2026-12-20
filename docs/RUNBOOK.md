# Runbook — Bazaar El-Nil

## 1. Check the service

```bash
curl -s https://bazaar-el-nil.vercel.app/health | jq .
curl -s https://bazaar-el-nil.vercel.app/api/catalog | jq '.products | length'
```

`/health` checks the database; the catalog returns 31 products, the fastest proof that the seed landed.

## 2. Run it locally

```bash
npm ci
export DATABASE_URL="postgresql://user:pass@host/db"
node scripts/init-db.js && node scripts/seed.js
node server.js          # http://127.0.0.1:3000
```

## 3. Environment

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | Postgres connection string, required |
| `RATE_LIMIT` | request budget per client |
| `APP_VERSION` | reported on `/health` |

## 4. Tests, the way CI runs them

```bash
npm test                       # pricing, stock and API tests with coverage
node tests/api.e2e.mjs         # end-to-end against a running app
node scripts/load-test.mjs     # 200 requests
node scripts/status-report.mjs # writes status.json
```

## 5. Deploy

Push to `main`: Vercel deploys the API, and the store page publishes to GitHub Pages from the same branch.

## 6. Rollback

Revert the commit and push. Orders and stock live in Postgres; a code rollback does not move them, so a wrong stock decrement
has to be corrected with a movement, not by reverting code.

## 7. Backup and restore

```bash
pg_dump "$DATABASE_URL" -Fc > bazaar-$(date +%F).dump
pg_restore -d "$DATABASE_URL" --clean --if-exists bazaar-$(date +%F).dump
```

No drill result is recorded in `status.json` for this project; the export is the only backup that exists.

## 8. When something looks wrong

1. `GET /health` — the database check.
2. `GET /api/catalog` — an empty list means the seed did not run.
3. `GET /api/orders/:number?phone=` — tracking; a wrong phone returns nothing by design.
4. Take the request id from the response headers and grep the logs.

| Symptom | Likely cause | What to do |
| --- | --- | --- |
| Order refused | not enough stock, or a quantity below the unit step | the response says which |
| Discount code ignored | it does not meet its threshold | the response carries the reason; check the code rules |
| Tracking returns nothing | the phone does not match the order | ask the customer for the number used at checkout |
| Price looks odd | it is an observation from one receipt | the product sheet shows the shop, city and date |
