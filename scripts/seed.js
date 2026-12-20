const fs = require('node:fs');
const path = require('node:path');
const { getPool } = require('../lib/db');
const { round2 } = require('../lib/pricing');

const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'data', 'catalog.json'), 'utf8'));
const rates = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'data', 'rates.json'), 'utf8'));

// Stock is this shop's own inventory, set deterministically per product so a reseed is stable.
function stockFor(code) {
  let h = 0;
  for (const ch of String(code)) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return 6 + (h % 25);
}

(async () => {
  const db = getPool();
  let n = 0;
  for (const p of catalog) {
    const priceEgp = round2(p.price_eur * rates.rate);
    await db.query(
      `INSERT INTO products (code,name,name_ar,brand,quantity,image_url,category,nutriscore,price_egp,price_eur,price_date,shop,city,country,observations,stock)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       ON CONFLICT (code) DO UPDATE SET name=EXCLUDED.name, price_egp=EXCLUDED.price_egp, price_eur=EXCLUDED.price_eur,
         price_date=EXCLUDED.price_date, stock=EXCLUDED.stock, image_url=EXCLUDED.image_url, category=EXCLUDED.category`,
      [p.code, p.name, p.name_ar, p.brand, p.quantity, p.image_url, p.category, p.nutriscore,
       priceEgp, p.price_eur, p.price_date, p.shop, p.city, p.country, p.observations, stockFor(p.code)]
    );
    n++;
  }
  await db.query("INSERT INTO settings (key,value) VALUES ('rates',$1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [JSON.stringify(rates)]);
  const stats = await db.query('SELECT count(*)::int AS n, min(price_egp) AS lo, max(price_egp) AS hi FROM products');
  console.log('products', n, stats.rows[0], 'rate', rates.rate, rates.date);
  await db.end();
})().catch(e => { console.error(e.message); process.exit(1); });
