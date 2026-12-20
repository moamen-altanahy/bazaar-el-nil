# Technical decisions — Bazaar El-Nil

## D-001 — The browser holds codes and quantities, nothing else

**Chosen.** The cart posts product codes and quantities; the server prices every line from its own table and returns the totals.
**Rejected.** A cart that carries prices and a total.
**Why.** A price in the browser is a price a customer can change, and a stale price is a wrong order.
**Cost.** Pricing a cart change is a round trip.

## D-002 — Every price shows the receipt behind it

**Chosen.** `price_observations` stores the shop, the city and the date for a price, and the product sheet shows them next to the
number of observations for that barcode.
**Rejected.** A price column with no provenance.
**Why.** A grocery price is an observation, not a fact; showing where it came from is what makes it checkable, and it is the
honest way to use public receipt data.
**Cost.** More data to keep, and a product with one observation looks less certain than one with twenty, which is true.

## D-003 — Stock is decremented inside the order transaction

**Chosen.** The order and its lines are written and the stock decremented in one transaction with row locks.
**Rejected.** A stock check before the write.
**Why.** Two orders for the last unit is the normal failure of a store; a lock inside the transaction is the only thing that
holds.
**Cost.** Orders for one product serialise for the length of the transaction.

## D-004 — A refused discount code says why

**Chosen.** `BAZAAR10` and `WELCOME50` are validated server-side, and a code that does not qualify returns the reason.
**Rejected.** Silently dropping an ineligible code.
**Why.** A code that disappears makes the customer think it applied; the reason is the only useful answer.
**Cost.** The UI has to render a refusal, which is more work than hiding it.

## D-005 — Tracking needs the phone number

**Chosen.** `GET /api/orders/:number` returns the order only when the mobile on it matches.
**Rejected.** A tracking page keyed on the order number alone.
**Why.** Order numbers are sequential and guessable; the phone number is the cheapest second factor a customer already knows.
**Cost.** A customer who mistypes their phone cannot track the order and has to call.

## D-006 — Numbers on the status page come from the run

**Chosen.** `status.json` is written from the test, e2e and load outputs.
**Rejected.** Typed numbers.
**Why.** The page must describe the deployed code.
**Cost.** CI needs write permission, and the commit carrying the numbers deploys.

## Limits of the free tier

- A restore drill runs and its report is committed: `scripts/restore-drill.mjs` restores a backup into a scratch database and compares every table's row count; the last run compared 6 tables and 2 rows and they matched (`docs/restore-drill.json`).
- Staging is a second deployment of the same code with its own database, at https://bazaar-el-nil-staging.vercel.app.
- Prices are observations, not a live feed; the product sheet says which shop, city and date.
