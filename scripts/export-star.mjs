// Export the shop's star schema from the database, as CSV a BI tool can load.
//
// The catalogue is already in Postgres (scripts/init-db.js + scripts/seed.js); this writes it out as
// a star: a fact per price, order and order line, and a dimension per thing you filter by. Nothing
// here is typed by hand.
//
//   DATABASE_URL=... node scripts/export-star.mjs [outDir]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] || path.join(here, '..', 'data', 'star');

// Dimensions first, then the facts that point at them. Each dimension is written from what the
// facts reference, so the model never carries a key with no row behind it.
const FILES = [
  ['dim_product', `SELECT code, name, category, brand, shop, city, nutriscore
                     FROM products ORDER BY code`],
  ['dim_zone', `SELECT id AS zone_id, name, fee, free_over FROM zones ORDER BY id`],
  ['dim_date', `SELECT d AS date_key, CAST(SUBSTR(d, 1, 4) AS INTEGER) AS year,
                       CAST(SUBSTR(d, 6, 2) AS INTEGER) AS month_num
                  FROM (SELECT price_date::text AS d FROM products
                        UNION SELECT created_at::date::text FROM orders) AS dates
                  ORDER BY 1`],
  ['fact_price', `SELECT code, price_date::text AS date_key, price_egp, price_eur, observations, stock
                    FROM products ORDER BY code`],
  ['fact_order', `SELECT id AS order_id, number, zone_id, zone_name, created_at::date::text AS date_key,
                         subtotal, discount, discount_code, delivery, total, vat_included, status
                    FROM orders ORDER BY created_at, id`],
  ['fact_order_item', `SELECT id AS order_item_id, order_id, code, name, price, qty,
                              ROUND(price * qty, 2) AS line_total
                         FROM order_items ORDER BY order_id, id`],
];

// A table that happens to be empty still gets its header, so a BI tool sees the columns.
const EMPTY_HEADERS = {
  fact_order: ['order_id', 'number', 'zone_id', 'zone_name', 'date_key', 'subtotal', 'discount',
    'discount_code', 'delivery', 'total', 'vat_included', 'status'],
  fact_order_item: ['order_item_id', 'order_id', 'code', 'name', 'price', 'qty', 'line_total'],
};

const quote = (v) => {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is required: this exports the real database, not a sample');
  process.exit(1);
}
const client = new pg.Client({ connectionString: url });
await client.connect();
fs.mkdirSync(OUT, { recursive: true });
const counts = {};
for (const [name, sql] of FILES) {
  const { rows, fields } = await client.query(sql);
  const header = rows.length ? fields.map((f) => f.name).join(',') : (EMPTY_HEADERS[name] || []).join(',');
  const body = rows.map((r) => fields.map((f) => quote(r[f.name])).join(',')).join('\n');
  fs.writeFileSync(path.join(OUT, name + '.csv'), header + '\n' + (body ? body + '\n' : ''), 'utf8');
  counts[name] = rows.length;
}
await client.end();
for (const [name, n] of Object.entries(counts)) console.log(`${name}: ${n} rows`);
if (!counts.fact_price) {
  console.error('no prices: the export is only headers');
  process.exit(1);
}
