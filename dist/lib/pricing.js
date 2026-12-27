"use strict";
// Pure cart and order math for Bazaar El-Nil. No I/O, so it is directly testable.
// Egyptian retail prices already include VAT, so the cart never adds tax on top;
// the VAT share is reported for the receipt only.
Object.defineProperty(exports, "__esModule", { value: true });
exports.VAT_RATE = void 0;
exports.round2 = round2;
exports.lineTotal = lineTotal;
exports.subtotal = subtotal;
exports.vatIncluded = vatIncluded;
exports.deliveryFee = deliveryFee;
exports.discountFor = discountFor;
exports.totals = totals;
exports.stockProblem = stockProblem;
exports.orderNumber = orderNumber;
exports.normalizeItems = normalizeItems;
exports.validPhone = validPhone;
exports.VAT_RATE = 0.14;
function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}
function lineTotal(price, qty) {
    if (!Number.isFinite(price) || price < 0)
        throw new Error('bad price');
    if (!Number.isInteger(qty) || qty < 1)
        throw new Error('bad quantity');
    return round2(price * qty);
}
function subtotal(lines) {
    return round2(lines.reduce((sum, l) => sum + lineTotal(l.price, l.qty), 0));
}
function vatIncluded(total) {
    // price already includes VAT: the tax share is total - total / (1 + rate)
    return round2(total - total / (1 + exports.VAT_RATE));
}
// zones: [{ id, name, fee, free_over }]
function deliveryFee(zone, sub) {
    if (!zone)
        throw new Error('unknown zone');
    if (zone.free_over !== null && zone.free_over !== undefined && sub >= zone.free_over)
        return 0;
    return round2(zone.fee);
}
// code: { code, kind, value, min_basket, expires_at, active }
function discountFor(code, sub, now = new Date()) {
    if (!code)
        return { code: null, amount: 0, reason: null };
    if (!code.active)
        return { code: null, amount: 0, reason: 'الكود مش شغال' };
    if (code.expires_at && new Date(code.expires_at) < now)
        return { code: null, amount: 0, reason: 'الكود منتهي' };
    if (sub < Number(code.min_basket))
        return { code: null, amount: 0, reason: 'الحد الأدنى للكود ' + Number(code.min_basket) + ' ج.م' };
    const amount = code.kind === 'percent' ? round2(sub * Number(code.value) / 100) : round2(Number(code.value));
    return { code: code.code, amount: Math.min(amount, sub), reason: null };
}
function totals(opts) {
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
function stockProblem(items, stock) {
    for (const it of items) {
        const have = stock[it.code];
        if (have === undefined)
            return { code: it.code, reason: 'missing' };
        if (it.qty > have)
            return { code: it.code, reason: 'short', have };
    }
    return null;
}
function orderNumber(date, seq) {
    const y = date.getFullYear().toString().slice(2);
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `BZ-${y}${m}${d}-${String(seq).padStart(4, '0')}`;
}
function normalizeItems(raw, catalog) {
    const byCode = new Map(catalog.map(p => [p.code, p]));
    const merged = new Map();
    for (const it of Array.isArray(raw) ? raw : []) {
        const code = String(it.code || '');
        const qty = Number(it.qty);
        if (!byCode.has(code))
            throw new Error('منتج غير موجود: ' + code);
        if (!Number.isInteger(qty) || qty < 1 || qty > 50)
            throw new Error('كمية غير صحيحة');
        merged.set(code, (merged.get(code) || 0) + qty);
    }
    if (!merged.size)
        throw new Error('السلة فاضية');
    return [...merged.entries()].map(([code, qty]) => ({ code, qty, price: Number(byCode.get(code).price_egp) }));
}
function validPhone(phone) {
    const digits = String(phone || '').replace(/[^\d]/g, '');
    return digits.length >= 10 && digits.length <= 15;
}
