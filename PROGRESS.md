# Bazaar El-Nil — progress

## Decision on data
- Catalog from **Open Prices** (prices.openfoodfacts.org): prices typed from real shop receipts, EUR observations, each row keeps shop / city / country / receipt date.
- Product name, brand, quantity, category, photo from **Open Food Facts** by barcode.
- Shop prices shown in EGP converted with the **Frankfurter** ECB reference rate (rate + date stored in DB and shown in the footer).
- Egypt has only 4 locations / 6 prices in Open Prices, too thin for a store, so the catalog uses EUR observations and converts. Footer must say this plainly.

## State
- `scripts/fetch-data.py` — written and patched (date guard, 7 price pages). **Too slow to finish inside one 120s call**: it fetches 7 pages of 100 prices then ~36 Open Food Facts product lookups. Needs to run with more time or in two stages.
  - Suggested fix: split into two scripts — `fetch-prices.py` (pages only, writes /tmp/prices_all.json) and `fetch-details.py` (reads that file, looks up photos, writes data/catalog.json). Or raise pages back to 14 once staged.
- Nothing else built yet: no lib/pricing.js, api, scripts, ui, README, db.

## Plan for the store
- Categories: مشروبات / ألبان / سناكس وحلويات / فطار ومخبوزات / بقالة / عناية وتنظيف.
- Logic `lib/pricing.js`: line totals, subtotal, zone delivery fee, free delivery threshold, discount code (percent, min basket, expiry), VAT 14% (Egypt), stock check, rounding to 2dp. Tests.
- Tables: products, stock, orders, order_items, codes. Checkout recomputes totals server-side in a transaction and decrements stock; order number + phone tracking page.
- UI: grid + category chips + search, product sheet, cart in localStorage, checkout, order tracking. Reuse Zaafaran styles with a warm amber accent.
- Live: repo `bazaar-el-nil`, Pages, Vercel project, Neon db `bazaar` (created).
- Then Lyaqati (8) and the videos/case studies for all five.
