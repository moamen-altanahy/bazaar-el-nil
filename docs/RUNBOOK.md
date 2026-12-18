# Runbook — Bazaar El-Nil: Mini Online Store

## Run it locally

```bash
npm ci
node server.js
```

Then open http://127.0.0.1:3000/health — it answers `{"status":"ok"}` when the database is reachable.

## Environment

| Variable | Meaning |
| --- | --- |
| `PORT` | Port the app listens on |
| `DATABASE_URL` | Database connection string where the project uses a server |
| `RATE_LIMIT` / `WRITE_LIMIT_PER_HOUR` | Per-client request budgets |
| `GIT_COMMIT` | Commit shown on `/health`; CI sets it |
| `APP_VERSION` | Version shown on `/health` |

## Tests

```bash
node scripts/test-run.mjs 'tests/*.test.js'
node scripts/load-test.mjs        # p95 against a running copy
```

## Deploy

Push to `main`; CI runs the suite, writes `status.json`, commits it back, and the host deploys that commit.
Push to `staging` for the second deployment with its own data.

## Rollback

Revert the bad commit on `main` and push. The host redeploys the previous commit; `status.json` follows it,
so the status page always describes the code that is serving.

## Restore from backup

Postgres: `pg_dump` and `pg_restore` into a fresh database, then compare row counts for products, orders and order_items. The catalog can also be rebuilt from `data/catalog.json` with `node scripts/seed.js`.

## When something looks wrong

1. `curl -s <url>/health` — 503 means a dependency is down; the body names which one.
2. `<url>/status` — the numbers from the last CI run, including the run link.
3. Grep the log for the request id the user reported: `requestId=<id>`.
4. `curl -s <url>/api/errors/summary` — the last client-side errors with their request ids.
