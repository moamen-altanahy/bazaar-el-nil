# Case study — Bazaar El-Nil: Mini Online Store

## The problem

A small importer sells through a static page and a phone. Prices change with the supplier's receipts, delivery fees depend on the zone, and discount codes have to be honoured exactly; a cart total computed in the browser is a total the shop cannot trust.

## The solution

A small imported-goods store: catalogue, delivery zones, discount codes, stock checks and orders whose totals are always recomputed on the server.

## What was hard

['Stock has to be checked at quote time and again at order time, because a quote can sit in a browser for an hour.', 'Discount codes and free-delivery thresholds interact: the order in which they apply changes the total, so the rule is written once and tested against the boundaries.', 'The handler is plain http on a serverless function, so every piece of Express-like behaviour (body limits, content types, error shapes) is written by hand.']

## Result

Measured on the deployment itself, from the run the status page links to:

- **37 tests passing** (28 unit/integration, 9 end-to-end), 0 failing.
- **81.7% line coverage**, 74.1% branch coverage, measured by the runner with the exclusions written in the config.
- **27.3 ms p95** over 200 requests at concurrency 10, 0 failed and 0 rate-limited.
- Run 50283934290 on commit 9f176683b2, 2026-12-18T11:16:57.663Z.

These numbers are written by CI into `status.json` and rendered at `/status`; none of them is typed by hand.

---

Numbers in this case study come from the status page of the live deployment (`/status`), which is written by
the CI pipeline from the real test, coverage and load runs.
