# The star schema, exported from the database

Written by `scripts/export-star.mjs`, which reads the same Postgres tables the shop reads:

    DATABASE_URL=... node scripts/export-star.mjs            # writes data/star/
    DATABASE_URL=... node scripts/export-star.mjs /tmp/star  # somewhere else

| file | grain | keys |
| --- | --- | --- |
| `fact_price.csv` | one product, on the day its price was recorded | `code` → `dim_product`, `date_key` → `dim_date`; the EGP and EUR prices, the observations and the stock |
| `fact_order.csv` | one order | `zone_id` → `dim_zone`, `date_key` → `dim_date`; subtotal, discount, delivery, total, the VAT inside it, and the status. Empty until the shop takes an order, and it carries its header |
| `fact_order_item.csv` | one line on an order | `order_id` → `fact_order`, `code` → `dim_product`; price, quantity and line total |
| `dim_product.csv` | one product | `code`, with category, brand, shop and city |
| `dim_zone.csv` | one delivery zone | `zone_id`, with its fee and free-delivery threshold |
| `dim_date.csv` | one date a price or an order refers to | `date_key`, with its year and month |

In Power BI: `fact_price[code]` → `dim_product`, `fact_price[date_key]` → `dim_date`,
`fact_order[zone_id]` → `dim_zone`, `fact_order_item[order_id]` → `fact_order`. The basket value by
zone, the discount the codes gave away, the stock at risk and the price gap between the Egyptian and
the European shelf are then one pivot against the same slicers.

Counts from the shop's own catalogue, not a sample: 31 products with their recorded prices, 5
delivery zones, over 4 dates.
