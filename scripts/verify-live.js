// End-to-end check against a running Bazaar El-Nil API.
const base = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
const assert = require('node:assert');

async function call(path, options) {
  const res = await fetch(base + '/api/' + path, Object.assign({ headers: { 'Content-Type': 'application/json' } }, options || {}));
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

(async () => {
  const health = await call('health');
  assert.equal(health.data.ok, true);

  const cat = (await call('catalog')).data;
  assert.ok(cat.products.length >= 25, 'expected at least 25 products, got ' + cat.products.length);
  assert.equal(cat.zones.length, 5, 'five delivery zones');
  assert.ok(cat.codes.length >= 2, 'discount codes present');
  assert.ok(cat.rates && cat.rates.rate > 0, 'rate stored');
  const inStock = cat.products.filter(p => p.stock > 2);
  assert.ok(inStock.length >= 3, 'enough stock to test');
  const [a, b] = inStock;

  // quote: subtotal is computed server-side from the catalog prices
  const q = await call('quote', { method: 'POST', body: JSON.stringify({ items: [{ code: a.code, qty: 2 }, { code: b.code, qty: 1 }], zone: 'mohandessin' }) });
  assert.equal(q.status, 200);
  const expectedSub = Math.round((a.price * 2 + b.price) * 100) / 100;
  assert.equal(q.data.totals.subtotal, expectedSub, 'subtotal must equal catalog prices');
  assert.ok(q.data.totals.total >= q.data.totals.subtotal, 'total includes delivery');

  // a code below its minimum basket is refused with a reason, not silently ignored
  const cheap = cat.products.filter(p => p.price < 100 && p.stock > 2)[0];
  if (cheap) {
    const bad = await call('quote', { method: 'POST', body: JSON.stringify({ items: [{ code: cheap.code, qty: 1 }], zone: 'mohandessin', code: 'BAZAAR10' }) });
    assert.equal(bad.status, 200);
    assert.ok(bad.data.totals.discount_reason, 'expected a minimum-basket reason');
  }

  // unknown code
  const badCode = await call('quote', { method: 'POST', body: JSON.stringify({ items: [{ code: a.code, qty: 1 }], zone: 'mohandessin', code: 'NOPE' }) });
  assert.equal(badCode.status, 400);

  // over-stock is refused
  const over = await call('orders', { method: 'POST', body: JSON.stringify({ name: 'اختبار', phone: '01034731274', address: 'شارع التحرير 12، الدقي، الجيزة', zone: 'mohandessin', items: [{ code: a.code, qty: 50 }] }) });
  assert.equal(over.status, 409, 'over-stock order must be refused');

  // bad phone
  const badPhone = await call('orders', { method: 'POST', body: JSON.stringify({ name: 'اختبار', phone: '12', address: 'شارع التحرير 12، الدقي، الجيزة', zone: 'mohandessin', items: [{ code: a.code, qty: 1 }] }) });
  assert.equal(badPhone.status, 400);

  // real order
  const before = (await call('catalog')).data.products.find(p => p.code === a.code).stock;
  const created = await call('orders', { method: 'POST', body: JSON.stringify({ name: 'معتز تجربة', phone: '01034731274', address: 'شارع التحرير 12، الدقي، الجيزة', zone: 'mohandessin', items: [{ code: a.code, qty: 2 }, { code: b.code, qty: 1 }] }) });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const order = created.data.order;
  assert.match(order.number, /^BZ-\d{6}-\d{4}$/);
  assert.equal(order.total, Math.round((order.subtotal - order.discount + order.delivery) * 100) / 100);

  const after = (await call('catalog')).data.products.find(p => p.code === a.code).stock;
  assert.equal(after, before - 2, 'stock must go down by the ordered quantity');

  // tracking
  const tracked = await call('orders?number=' + order.number + '&phone=01034731274');
  assert.equal(tracked.status, 200);
  assert.equal(tracked.data.order.number, order.number);
  const wrong = await call('orders?number=' + order.number + '&phone=01111111111');
  assert.equal(wrong.status, 404, 'another phone must not see the order');

  console.log('OK', base, '| products', cat.products.length, '| order', order.number, '| total', order.total, 'EGP | vat', order.vat_included);
})().catch(e => { console.error('VERIFY FAILED:', e.message); process.exit(1); });
