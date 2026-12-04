const test = require('node:test');
const assert = require('node:assert');
const P = require('../lib/pricing');

const zones = { moh: { id: 'moh', name: 'المهندسين', fee: 35, free_over: 750 } };

test('line total and subtotal round to piastres', () => {
  assert.equal(P.lineTotal(12.345, 3), 37.04);
  assert.equal(P.subtotal([{ price: 20.1, qty: 2 }, { price: 5.55, qty: 1 }]), 45.75);
});

test('bad quantities are refused', () => {
  assert.throws(() => P.lineTotal(10, 0));
  assert.throws(() => P.lineTotal(10, 1.5));
  assert.throws(() => P.lineTotal(-1, 2));
});

test('delivery fee applies under the threshold and disappears above it', () => {
  assert.equal(P.deliveryFee(zones.moh, 300), 35);
  assert.equal(P.deliveryFee(zones.moh, 750), 0);
  assert.equal(P.deliveryFee({ id: 'x', fee: 0, free_over: null }, 10), 0);
  assert.throws(() => P.deliveryFee(null, 100));
});

test('percent code needs the minimum basket and is capped at the subtotal', () => {
  const code = { code: 'BAZAAR10', kind: 'percent', value: 10, min_basket: 500, active: true, expires_at: '2027-06-30T00:00:00Z' };
  const now = new Date('2026-12-04T00:00:00Z');
  assert.equal(P.discountFor(code, 400, now).amount, 0);
  assert.match(P.discountFor(code, 400, now).reason, /الحد الأدنى/);
  assert.equal(P.discountFor(code, 600, now).amount, 60);
  assert.equal(P.discountFor({ ...code, value: 500 }, 600, now).amount, 600);
});

test('expired and inactive codes are refused', () => {
  const now = new Date('2026-12-04T00:00:00Z');
  assert.equal(P.discountFor({ code: 'OLD', kind: 'fixed', value: 10, min_basket: 0, active: true, expires_at: '2026-01-01T00:00:00Z' }, 500, now).amount, 0);
  assert.equal(P.discountFor({ code: 'OFF', kind: 'fixed', value: 10, min_basket: 0, active: false }, 500, now).amount, 0);
});

test('totals: discount lowers the basket, then delivery is decided on the discounted total', () => {
  const t = P.totals({
    lines: [{ price: 400, qty: 2 }],
    zone: { id: 'moh', name: 'المهندسين', fee: 35, free_over: 750 },
    code: { code: 'BAZAAR10', kind: 'percent', value: 10, min_basket: 500, active: true, expires_at: '2027-06-30T00:00:00Z' },
    now: new Date('2026-12-04T00:00:00Z')
  });
  assert.equal(t.subtotal, 800);
  assert.equal(t.discount, 80);
  assert.equal(t.delivery, 35);         // 720 after discount is below the 750 threshold, so the fee applies
  assert.equal(t.total, 755);
});

test('VAT is reported as the share already inside the total', () => {
  assert.equal(P.vatIncluded(114), 14);
  assert.equal(P.vatIncluded(57), 7);
});

test('stock problems are reported before an order is accepted', () => {
  const stock = { a: 3, b: 0 };
  assert.equal(P.stockProblem([{ code: 'a', qty: 3 }], stock), null);
  assert.deepEqual(P.stockProblem([{ code: 'a', qty: 4 }], stock), { code: 'a', reason: 'short', have: 3 });
  assert.deepEqual(P.stockProblem([{ code: 'zz', qty: 1 }], stock), { code: 'zz', reason: 'missing' });
});

test('cart items are merged, validated and priced from the catalog', () => {
  const catalog = [{ code: 'a', price_egp: '12.50' }, { code: 'b', price_egp: 7 }];
  const items = P.normalizeItems([{ code: 'a', qty: 1 }, { code: 'a', qty: 2 }], catalog);
  assert.deepEqual(items, [{ code: 'a', qty: 3, price: 12.5 }]);
  assert.throws(() => P.normalizeItems([{ code: 'zz', qty: 1 }], catalog));
  assert.throws(() => P.normalizeItems([], catalog));
  assert.throws(() => P.normalizeItems([{ code: 'a', qty: 51 }], catalog));
});

test('order numbers are readable and unique per day', () => {
  const d = new Date('2026-12-04T10:00:00Z');
  assert.equal(P.orderNumber(d, 7), 'BZ-261204-0007');
});

test('phone validation accepts Egyptian mobiles and rejects junk', () => {
  assert.equal(P.validPhone('01034731274'), true);
  assert.equal(P.validPhone('+20 103 473 1274'), true);
  assert.equal(P.validPhone('123'), false);
});
