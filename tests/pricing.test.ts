import * as P from '../src/lib/pricing';

const zones = { moh: { id: 'moh', name: 'المهندسين', fee: 35, free_over: 750 } };

test('line total and subtotal round to piastres', () => {
  expect(P.lineTotal(12.345, 3)).toBe(37.04);
  expect(P.subtotal([{ price: 20.1, qty: 2 }, { price: 5.55, qty: 1 }])).toBe(45.75);
});

test('bad quantities are refused', () => {
  expect(() => P.lineTotal(10, 0)).toThrow();
  expect(() => P.lineTotal(10, 1.5)).toThrow();
  expect(() => P.lineTotal(-1, 2)).toThrow();
});

test('delivery fee applies under the threshold and disappears above it', () => {
  expect(P.deliveryFee(zones.moh, 300)).toBe(35);
  expect(P.deliveryFee(zones.moh, 750)).toBe(0);
  expect(P.deliveryFee({ id: 'x', fee: 0, free_over: null }, 10)).toBe(0);
  expect(() => P.deliveryFee(null, 100)).toThrow();
});

test('percent code needs the minimum basket and is capped at the subtotal', () => {
  const code = { code: 'BAZAAR10', kind: 'percent', value: 10, min_basket: 500, active: true, expires_at: '2027-06-30T00:00:00Z' };
  const now = new Date('2026-12-04T00:00:00Z');
  expect(P.discountFor(code, 400, now).amount).toBe(0);
  expect(P.discountFor(code, 400, now).reason).toMatch(/الحد الأدنى/);
  expect(P.discountFor(code, 600, now).amount).toBe(60);
  expect(P.discountFor({ ...code, value: 500 }, 600, now).amount).toBe(600);
});

test('expired and inactive codes are refused', () => {
  const now = new Date('2026-12-04T00:00:00Z');
  expect(P.discountFor({ code: 'OLD', kind: 'fixed', value: 10, min_basket: 0, active: true, expires_at: '2026-01-01T00:00:00Z' }, 500, now).amount).toBe(0);
  expect(P.discountFor({ code: 'OFF', kind: 'fixed', value: 10, min_basket: 0, active: false }, 500, now).amount).toBe(0);
});

test('totals: discount lowers the basket, then delivery is decided on the discounted total', () => {
  const t = P.totals({
    lines: [{ price: 400, qty: 2 }],
    zone: { id: 'moh', name: 'المهندسين', fee: 35, free_over: 750 },
    code: { code: 'BAZAAR10', kind: 'percent', value: 10, min_basket: 500, active: true, expires_at: '2027-06-30T00:00:00Z' },
    now: new Date('2026-12-04T00:00:00Z')
  });
  expect(t.subtotal).toBe(800);
  expect(t.discount).toBe(80);
  expect(t.delivery).toBe(35);         // 720 after discount is below the 750 threshold, so the fee applies
  expect(t.total).toBe(755);
});

test('VAT is reported as the share already inside the total', () => {
  expect(P.vatIncluded(114)).toBe(14);
  expect(P.vatIncluded(57)).toBe(7);
});

test('stock problems are reported before an order is accepted', () => {
  const stock = { a: 3, b: 0 };
  expect(P.stockProblem([{ code: 'a', qty: 3 }], stock)).toBe(null);
  expect(P.stockProblem([{ code: 'a', qty: 4 }], stock)).toEqual({ code: 'a', reason: 'short', have: 3 });
  expect(P.stockProblem([{ code: 'zz', qty: 1 }], stock)).toEqual({ code: 'zz', reason: 'missing' });
});

test('cart items are merged, validated and priced from the catalog', () => {
  const catalog = [{ code: 'a', price_egp: '12.50' }, { code: 'b', price_egp: 7 }];
  const items = P.normalizeItems([{ code: 'a', qty: 1 }, { code: 'a', qty: 2 }], catalog);
  expect(items).toEqual([{ code: 'a', qty: 3, price: 12.5 }]);
  expect(() => P.normalizeItems([{ code: 'zz', qty: 1 }], catalog)).toThrow();
  expect(() => P.normalizeItems([], catalog)).toThrow();
  expect(() => P.normalizeItems([{ code: 'a', qty: 51 }], catalog)).toThrow();
});

test('order numbers are readable and unique per day', () => {
  const d = new Date('2026-12-04T10:00:00Z');
  expect(P.orderNumber(d, 7)).toBe('BZ-261204-0007');
});

test('phone validation accepts Egyptian mobiles and rejects junk', () => {
  expect(P.validPhone('01034731274')).toBe(true);
  expect(P.validPhone('+20 103 473 1274')).toBe(true);
  expect(P.validPhone('123')).toBe(false);
});
