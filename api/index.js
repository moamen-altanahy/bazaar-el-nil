// Bazaar El-Nil API. Every price comes from the products table; the cart total is
// always recomputed here, never taken from the browser.
const P = require('../lib/pricing');
const { getPool } = require('../lib/db');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

function send(res, status, body) {
  res.statusCode = status;
  for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', c => { raw += c; if (raw.length > 200000) reject(new Error('too large')); });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch (e) { reject(new Error('bad json')); } });
    req.on('error', reject);
  });
}

async function loadProducts(db) {
  const { rows } = await db.query('SELECT * FROM products ORDER BY category, name');
  return rows;
}

async function loadZones(db) {
  const { rows } = await db.query('SELECT id, name, fee, free_over FROM zones ORDER BY fee');
  return rows.map(z => ({ ...z, fee: Number(z.fee), free_over: z.free_over === null ? null : Number(z.free_over) }));
}

async function quote(db, body) {
  const products = await loadProducts(db);
  const zones = await loadZones(db);
  const zone = zones.find(z => z.id === body.zone) || null;
  const items = P.normalizeItems(body.items, products);
  let code = null;
  if (body.code) {
    const { rows } = await db.query('SELECT * FROM codes WHERE upper(code) = upper($1)', [body.code]);
    code = rows[0] || null;
    if (!code) return { error: 'الكود مش موجود' };
  }
  const stock = Object.fromEntries(products.map(p => [p.code, p.stock]));
  const problem = P.stockProblem(items, stock);
  if (problem) return { error: 'الكمية المتاحة أقل من المطلوب', problem };
  const lines = items.map(i => ({ ...i, name: products.find(p => p.code === i.code).name }));
  const t = P.totals({ lines, zone: zone || { id: 'pickup', name: 'استلام', fee: 0, free_over: null }, code });
  return { lines, totals: t, zone: zone || null, zones };
}

async function createOrder(db, body) {
  const name = String(body.name || '').trim();
  const phone = String(body.phone || '').trim();
  const address = String(body.address || '').trim();
  if (name.length < 2) return { status: 400, body: { error: 'اكتب الاسم' } };
  if (!P.validPhone(phone)) return { status: 400, body: { error: 'رقم موبايل غير صحيح' } };
  if (address.length < 8) return { status: 400, body: { error: 'اكتب العنوان بالتفصيل' } };
  const zones = await loadZones(db);
  const zone = zones.find(z => z.id === body.zone);
  if (!zone) return { status: 400, body: { error: 'اختار منطقة التوصيل' } };

  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const codes = (Array.isArray(body.items) ? body.items : []).map(i => String(i.code || ''));
    const { rows: locked } = await client.query('SELECT * FROM products WHERE code = ANY($1) FOR UPDATE', [codes]);
    const items = P.normalizeItems(body.items, locked);
    const stock = Object.fromEntries(locked.map(p => [p.code, p.stock]));
    const problem = P.stockProblem(items, stock);
    if (problem) { await client.query('ROLLBACK'); return { status: 409, body: { error: 'الكمية المتاحة أقل من المطلوب', problem } }; }

    let codeRow = null;
    if (body.code) {
      const { rows } = await client.query('SELECT * FROM codes WHERE upper(code) = upper($1)', [body.code]);
      codeRow = rows[0] || null;
      if (!codeRow) { await client.query('ROLLBACK'); return { status: 400, body: { error: 'الكود مش موجود' } }; }
    }
    const lines = items.map(i => ({ ...i, name: locked.find(p => p.code === i.code).name }));
    const t = P.totals({ lines, zone, code: codeRow });
    if (codeRow && !t.discount_code) { await client.query('ROLLBACK'); return { status: 400, body: { error: t.discount_reason } }; }

    const ins = await client.query(
      `INSERT INTO orders (name, phone, address, zone_id, zone_name, subtotal, discount, discount_code, delivery, total, vat_included, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'new') RETURNING id, created_at`,
      [name, phone, address, zone.id, zone.name, t.subtotal, t.discount, t.discount_code, t.delivery, t.total, t.vat_included]
    );
    const id = ins.rows[0].id;
    const number = P.orderNumber(new Date(ins.rows[0].created_at), id);
    await client.query('UPDATE orders SET number = $1 WHERE id = $2', [number, id]);
    for (const l of lines) {
      await client.query('INSERT INTO order_items (order_id, code, name, price, qty) VALUES ($1,$2,$3,$4,$5)',
        [id, l.code, l.name, l.price, l.qty]);
      await client.query('UPDATE products SET stock = stock - $1 WHERE code = $2', [l.qty, l.code]);
    }
    await client.query('COMMIT');
    return { status: 201, body: { order: { id, number, ...t, zone: zone.name, name, phone, address, status: 'new', items: lines } } };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

async function track(db, number, phone) {
  if (!number) return { status: 400, body: { error: 'اكتب رقم الطلب' } };
  const digits = String(phone || '').replace(/[^\d]/g, '');
  const { rows } = await db.query('SELECT * FROM orders WHERE upper(number) = upper($1)', [number.trim()]);
  const order = rows[0];
  if (!order || (digits && order.phone.replace(/[^\d]/g, '').slice(-9) !== digits.slice(-9))) {
    return { status: 404, body: { error: 'مفيش طلب بالرقم ده' } };
  }
  const items = await db.query('SELECT code, name, price, qty FROM order_items WHERE order_id = $1 ORDER BY id', [order.id]);
  return {
    status: 200,
    body: {
      order: {
        number: order.number, status: order.status, created_at: order.created_at,
        subtotal: Number(order.subtotal), discount: Number(order.discount), delivery: Number(order.delivery),
        total: Number(order.total), zone: order.zone_name, address: order.address,
        items: items.rows.map(i => ({ ...i, price: Number(i.price) }))
      }
    }
  };
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
  let db;
  try {
    db = getPool();
    if (path === '/health') return send(res, 200, { ok: true, app: 'bazaar' });

    if (path === '/catalog' && req.method === 'GET') {
      const products = await loadProducts(db);
      const zones = await loadZones(db);
      const rates = (await db.query("SELECT value FROM settings WHERE key = 'rates'")).rows[0];
      const codes = (await db.query('SELECT code, kind, value, min_basket, expires_at FROM codes WHERE active ORDER BY code')).rows;
      return send(res, 200, {
        products: products.map(p => ({
          code: p.code, name: p.name, name_ar: p.name_ar, brand: p.brand, quantity: p.quantity,
          image_url: p.image_url, category: p.category, nutriscore: p.nutriscore,
          price: Number(p.price_egp), stock: p.stock,
          price_eur: Number(p.price_eur), price_date: p.price_date, shop: p.shop, city: p.city,
          observations: p.observations
        })),
        categories: [...new Set(products.map(p => p.category))],
        zones, codes, rates: rates ? rates.value : null
      });
    }

    if (path === '/product' && req.method === 'GET') {
      const code = url.searchParams.get('code');
      const { rows } = await db.query('SELECT * FROM products WHERE code = $1', [code]);
      if (!rows[0]) return send(res, 404, { error: 'منتج غير موجود' });
      const p = rows[0];
      const related = await db.query('SELECT code, name, image_url, price_egp FROM products WHERE category = $1 AND code <> $2 ORDER BY random() LIMIT 3', [p.category, p.code]);
      return send(res, 200, {
        product: { ...p, price_egp: Number(p.price_egp), price_eur: Number(p.price_eur) },
        related: related.rows.map(r => ({ ...r, price_egp: Number(r.price_egp) }))
      });
    }

    if (path === '/quote' && req.method === 'POST') {
      const body = await readBody(req);
      const q = await quote(db, body);
      return send(res, q.error ? 400 : 200, q);
    }

    if (path === '/orders' && req.method === 'POST') {
      const body = await readBody(req);
      const r = await createOrder(db, body);
      return send(res, r.status, r.body);
    }

    if (path === '/orders' && req.method === 'GET') {
      const r = await track(db, url.searchParams.get('number'), url.searchParams.get('phone'));
      return send(res, r.status, r.body);
    }

    return send(res, 404, { error: 'not found' });
  } catch (e) {
    return send(res, 500, { error: e.message || 'server error' });
  }
};
