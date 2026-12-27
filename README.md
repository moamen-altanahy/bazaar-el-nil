# بازار النيل — Bazaar El-Nil

A small imported-groceries store that actually works: real products, real prices taken from shopping receipts, a server-side cart, stock that goes down when an order lands, and an order you can track by number.

- **Store:** https://moamen-altanahy.github.io/bazaar-el-nil/
- **API:** https://bazaar-el-nil.vercel.app/api/catalog

[![CI](https://github.com/moamen-altanahy/bazaar-el-nil/actions/workflows/ci.yml/badge.svg)](https://github.com/moamen-altanahy/bazaar-el-nil/actions/workflows/ci.yml)

**Stack:** TypeScript (strict) · Node 22 · PostgreSQL 16 · Jest · Playwright
**Tests:** 31 unit tests under Jest, the API end-to-end checks and 7 Playwright browser tests run on every push. The badge is the latest CI run; the app's own status page prints the counts from that run.

## What it does

1. **Shop** — 31 products in five aisles (drinks, dairy, snacks and sweets, breakfast and bakery, pantry), searchable, with the units left in stock shown on each card.
2. **Cart** — quantities merge per product, the browser holds only product codes and quantities, and the server recomputes every line price from its own table. Stock is checked before the cart is priced.
3. **Delivery and codes** — five Cairo/Giza zones with their own fee and free-delivery threshold, and two discount codes: `BAZAAR10` (10% off over 500 EGP) and `WELCOME50` (50 EGP off over 300 EGP). A code that does not qualify comes back with the reason instead of silently disappearing.
4. **Order** — name, mobile and address are validated, the order is written with its items in one transaction, stock is decremented in the same transaction with row locks, and the customer gets a number like `BZ-261204-0002`.
5. **Track** — order number plus the mobile it was placed with. Another phone number gets nothing back.
6. **Product sheet** — every product shows the real observation behind its price: the shop, the city and the receipt date, next to the count of observations for that barcode.

## Data

| What | Where it comes from |
| --- | --- |
| Prices | **Open Prices** (`prices.openfoodfacts.org`) — prices typed in from real shopping receipts. Each row keeps the shop (`osm_name`), city and receipt date. |
| Product name, brand, quantity, photo, barcode, Nutri-Score | **Open Food Facts** by barcode |
| EUR → EGP rate | `open.er-api.com` reference rate, fetched at seed time and stored in `settings` with its date |

The catalog takes the latest EUR observation for each barcode among the 600 most recent receipt rows, one balanced pick per aisle. Egypt has only four shops and six prices in Open Prices today, which is why the catalog is built on European receipts and the shop sells them as imported goods; the footer on the page says exactly that, with the rate and its date.

Shop prices are `price_eur × rate`, rounded to piastres. Stock is this shop's own inventory, set deterministically per product so a reseed is stable.

Reproduce: `scripts/fetch-data.py` (prices, product details, rate) → `scripts/init-db.js` → `scripts/seed.js`.

## Core logic

`lib/pricing.js`, pure functions with no I/O:

- `lineTotal` / `subtotal` — piastre-accurate money, refuses bad prices and quantities.
- `deliveryFee(zone, subtotal)` — the zone's fee, waived at its threshold.
- `discountFor(code, subtotal, now)` — percent or fixed, minimum basket, expiry, inactive codes, capped at the basket.
- `totals({lines, zone, code})` — subtotal, discount, delivery decided on the discounted basket, total, and the VAT share already inside the price (Egyptian retail prices include 14% VAT).
- `stockProblem(items, stock)` — reports `short` with the units available, or `missing`.
- `normalizeItems` — merges duplicate lines, caps quantity, prices from the catalog.
- `orderNumber(date, seq)`, `validPhone`.

11 unit tests: `node --test tests/pricing.test.js`.

`scripts/verify-live.js` runs the whole flow against a live API: health, catalog shape, server-side subtotal matching catalog prices, a code below its minimum returning its reason, an unknown code rejected, an over-stock order refused with 409, a bad mobile refused, a real order created with a matching total, stock going down by exactly the ordered quantity, tracking working for the right phone and 404 for another.

## Run it locally

```bash
git clone https://github.com/moamen-altanahy/bazaar-el-nil
cd bazaar-el-nil
npm install
export DATABASE_URL="postgresql://user:pass@host/db?sslmode=require"
node scripts/init-db.js
node scripts/seed.js
node --test tests/pricing.test.js
node server.js                     # http://localhost:3000
node scripts/verify-live.js http://localhost:3000
```

## Screenshots

- `docs/shop.png` — the store at 390 px
- `docs/order.png` — a real order, tracked by number

## Stack

Static front end (RTL Arabic, no framework) on GitHub Pages · Node serverless functions on Vercel · PostgreSQL on Neon with row-locked stock updates.

## Note

Prices are the ones on real receipts on the dates shown, converted at the stored rate; they are not a live price feed. Stock and delivery fees are this shop's own.

## Production status

This deployment reports its own numbers. `GET /status` is a page inside the app that shows the test
count, coverage, the last CI run, a live health probe and the measured p95 response time; the same
numbers are available as JSON at `GET /status.json`. They are written by the CI pipeline from the
test, coverage and load runs and committed back, never typed by hand.

- `GET /health` — dependency check, 200 when everything answers, 503 when one does not; no login.
- `GET /status` — the status page; `GET /status.json` — the raw numbers.
- `POST /api/errors` — browser error reports; `GET /api/errors/summary` — the count and the last few.
- `GET /api/metrics` — requests served, 5xx count and p50/p95/p99 latency for this process since it started (per instance, not fleet-wide).
- `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/RUNBOOK.md`, `docs/CASE-STUDY.md`.
