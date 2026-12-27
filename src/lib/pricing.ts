// Pure cart and order math for Bazaar El-Nil. No I/O, so it is directly testable.
// Egyptian retail prices already include VAT, so the cart never adds tax on top;
// the VAT share is reported for the receipt only.

export interface Line { price: number; qty: number; code?: string }
// The fee calculation only needs the fee and the free-over threshold; the name is optional so a
// test can pass the smallest honest object.
export interface Zone { id: string; name?: string; fee: number; free_over?: number | null }
export interface DiscountCode {
  code: string;
  kind: 'percent' | 'fixed' | string;
  value: number | string;
  min_basket: number | string;
  expires_at?: string | Date | null;
  active: boolean;
}
export interface Discount { code: string | null; amount: number; reason: string | null }
export interface Totals {
  subtotal: number;
  discount: number;
  discount_code: string | null;
  discount_reason: string | null;
  delivery: number;
  total: number;
  vat_included: number;
  item_count: number;
}
export interface CatalogItem { code: string; price_egp: number | string; [key: string]: unknown }
export interface OrderItem { code: string; qty: number; price: number }
export interface StockProblem { code: string; reason: 'missing' | 'short'; have?: number }

export const VAT_RATE = 0.14;

export function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function lineTotal(price: number, qty: number): number {
  if (!Number.isFinite(price) || price < 0) throw new Error('bad price');
  if (!Number.isInteger(qty) || qty < 1) throw new Error('bad quantity');
  return round2(price * qty);
}

export function subtotal(lines: Line[]): number {
  return round2(lines.reduce((sum, l) => sum + lineTotal(l.price, l.qty), 0));
}

export function vatIncluded(total: number): number {
  // price already includes VAT: the tax share is total - total / (1 + rate)
  return round2(total - total / (1 + VAT_RATE));
}

// zones: [{ id, name, fee, free_over }]
export function deliveryFee(zone: Zone | null | undefined, sub: number): number {
  if (!zone) throw new Error('unknown zone');
  if (zone.free_over !== null && zone.free_over !== undefined && sub >= zone.free_over) return 0;
  return round2(zone.fee);
}

// code: { code, kind, value, min_basket, expires_at, active }
export function discountFor(code: DiscountCode | null | undefined, sub: number, now: Date = new Date()): Discount {
  if (!code) return { code: null, amount: 0, reason: null };
  if (!code.active) return { code: null, amount: 0, reason: 'الكود مش شغال' };
  if (code.expires_at && new Date(code.expires_at) < now) return { code: null, amount: 0, reason: 'الكود منتهي' };
  if (sub < Number(code.min_basket)) return { code: null, amount: 0, reason: 'الحد الأدنى للكود ' + Number(code.min_basket) + ' ج.م' };
  const amount = code.kind === 'percent' ? round2(sub * Number(code.value) / 100) : round2(Number(code.value));
  return { code: code.code, amount: Math.min(amount, sub), reason: null };
}

export function totals(opts: { lines: Line[]; zone: Zone; code?: DiscountCode | null; now?: Date }): Totals {
  const { lines, zone, code = null, now = new Date() } = opts;
  const sub = subtotal(lines);
  const disc = discountFor(code, sub, now);
  const afterDiscount = round2(sub - disc.amount);
  const fee = deliveryFee(zone, afterDiscount);
  const total = round2(afterDiscount + fee);
  return {
    subtotal: sub,
    discount: disc.amount,
    discount_code: disc.code,
    discount_reason: disc.reason,
    delivery: fee,
    total,
    vat_included: vatIncluded(total),
    item_count: lines.reduce((n, l) => n + l.qty, 0)
  };
}

// items: [{ code, qty }], stock: { code: units }
export function stockProblem(items: Array<{ code: string; qty: number }>, stock: Record<string, number>): StockProblem | null {
  for (const it of items) {
    const have = stock[it.code];
    if (have === undefined) return { code: it.code, reason: 'missing' };
    if (it.qty > have) return { code: it.code, reason: 'short', have };
  }
  return null;
}

export function orderNumber(date: Date, seq: number): string {
  const y = date.getFullYear().toString().slice(2);
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `BZ-${y}${m}${d}-${String(seq).padStart(4, '0')}`;
}

export function normalizeItems(raw: unknown, catalog: CatalogItem[]): OrderItem[] {
  const byCode = new Map(catalog.map(p => [p.code, p]));
  const merged = new Map<string, number>();
  for (const it of Array.isArray(raw) ? (raw as Array<Record<string, unknown>>) : []) {
    const code = String(it.code || '');
    const qty = Number(it.qty);
    if (!byCode.has(code)) throw new Error('منتج غير موجود: ' + code);
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) throw new Error('كمية غير صحيحة');
    merged.set(code, (merged.get(code) || 0) + qty);
  }
  if (!merged.size) throw new Error('السلة فاضية');
  return [...merged.entries()].map(([code, qty]) => ({ code, qty, price: Number((byCode.get(code) as CatalogItem).price_egp) }));
}

export function validPhone(phone: unknown): boolean {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  return digits.length >= 10 && digits.length <= 15;
}
