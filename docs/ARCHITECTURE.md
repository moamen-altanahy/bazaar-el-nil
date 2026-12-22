# Architecture — Bazaar El-Nil grocery store

**What it is.** A small imported-groceries store that actually works: 31 real products in five aisles with prices taken from
shopping receipts, a cart priced on the server, stock that goes down when an order lands, and an order a customer can track by
number and phone. Every product shows the observation behind its price: the shop, the city and the receipt date.

**Live store.** https://moamen-altanahy.github.io/bazaar-el-nil/ · **API.** https://bazaar-el-nil.vercel.app/api/catalog ·
**Code.** https://github.com/moamen-altanahy/bazaar-el-nil

## Components

| Layer | Technology | Why |
| --- | --- | --- |
| API | Node 22 serverless functions (`api/`) plus `server.js` locally | catalog, cart pricing, orders and tracking are small routes with real rules |
| Data | PostgreSQL | stock, orders and price observations need a database and a transaction |
| Pricing | server-side only | the browser holds product codes and quantities, nothing else |
| Frontend | static page on GitHub Pages | no build step, works on a phone |
| Hardening | request id, security headers, budgets, JSON logs, error sink, status page | once, for every route |

## Store rules

```
cart            the browser sends product codes and quantities; the server prices every line from its own table
stock           checked before the cart is priced; decremented in the order transaction with row locks
zones           five Cairo/Giza zones, each with its own fee and free-delivery threshold
codes           BAZAAR10: 10% off over 500 EGP; WELCOME50: 50 EGP off over 300 EGP
                a code that does not qualify comes back with the reason, never silently dropped
order number    BZ-261204-0002
tracking        order number plus the mobile it was placed with; another number gets nothing
price source    every product shows the shop, the city and the receipt date behind its price
```

## Data model

| Table | Carries |
| --- | --- |
| `products` | barcode, name, aisle, unit, price, stock |
| `price_observations` | the receipt behind a price: shop, city, date, amount |
| `orders` | public number, customer, mobile, address, zone, totals, status |
| `order_items` | product, quantity, unit price at the time of the order |
| `audit_log` | writes, with the request id |
| `error_events` | browser and server errors |

Invariants: a line price always comes from the server's table; stock never goes negative (row lock inside the order
transaction); an order keeps the price it was placed at; tracking requires the matching phone number.

## Routes

- `GET /api/catalog`, `POST /api/cart`, `POST /api/orders`, `GET /api/orders?number=&phone=` (tracking)
- `GET /health`, `GET /status`, `POST /api/errors`, `GET /api/errors/summary`

## Where the numbers on the status page come from

CI runs the unit and API tests with coverage, starts the app, runs the end-to-end script and the load test (200 requests), then
writes `status.json`, which `/status` renders. The committed run records 37 tests passed, 0 failed, coverage of 81.68%
statements (74.13% branches, 100% functions) and a p95 of 25.1 ms over 200 requests with 0 errors.

## Known limits

- A restore drill runs and its report is committed: `scripts/restore-drill.mjs` restores a backup into a scratch database and compares every table's row count; the last run compared 6 tables and 2 rows and they matched (`docs/restore-drill.json`).
- Prices are observations from public receipt data, not a live price feed; the product sheet says so per product.
- No payment processing: an order is placed, not paid.
- Staging is a second deployment of the same code with its own database, at https://bazaar-el-nil-staging.vercel.app.

## Audit log (added 22 Dec 2026)

An accepted order writes one row to `audit`: the action (`POST /api/orders`), the request id that is
also echoed in the response, and the order number. A refused order writes no row, because it changed
nothing. `GET /api/audit` returns the newest rows and is the evidence behind the Security row on the
status page — a log nobody can read is not proof of anything.
