"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
const P = __importStar(require("../lib/pricing"));
const db_1 = require("../lib/db");
const demo_probe_1 = require("../lib/demo-probe");
const H = __importStar(require("../lib/hardening"));
const node_crypto_1 = __importDefault(require("node:crypto"));
// eslint-disable-next-line @typescript-eslint/no-var-requires
const kit = require('../ops/kit_node.cjs');
function send(res, status, body, extra) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    if (extra)
        for (const [k, v] of Object.entries(extra))
            res.setHeader(k, v);
    res.end(JSON.stringify(body));
}
// The catalogue and its delivery zones change with a reseed, not with a visit, so a
// returning shopper revalidates them instead of downloading the whole thing again.
const CACHEABLE = 'public, max-age=60, stale-while-revalidate=300';
function cachedJson(req, res, payload) {
    const body = JSON.stringify(payload);
    const tag = H.etag(body);
    const inm = String((req.headers && (req.headers['if-none-match'] || req.headers['If-None-Match'])) || '');
    if (inm && inm.split(',').map((x) => x.trim()).includes(tag)) {
        res.statusCode = 304;
        res.setHeader('ETag', tag);
        res.setHeader('Cache-Control', CACHEABLE);
        res.end();
        return;
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('ETag', tag);
    res.setHeader('Cache-Control', CACHEABLE);
    res.end(body);
}
async function readBody(req) {
    if (req.body && typeof req.body === 'object')
        return req.body;
    const type = String((req.headers && (req.headers['content-type'] || req.headers['Content-Type'])) || '');
    if (!/^application\/json\b/i.test(type)) {
        const err = new Error('لازم الطلب يتبعت JSON');
        err.status = 415;
        throw err;
    }
    const raw = await H.readBodyLimited(req, H.MAX_BODY_BYTES);
    if (!raw)
        return {};
    try {
        return JSON.parse(raw);
    }
    catch (e) {
        const err = new Error('JSON غير صحيح');
        err.status = 400;
        throw err;
    }
}
async function loadProducts(db) {
    const { rows } = await db.query('SELECT * FROM products ORDER BY category, name');
    return rows;
}
async function loadZones(db) {
    const { rows } = await db.query('SELECT id, name, fee, free_over FROM zones ORDER BY fee');
    return rows.map((z) => ({ ...z, fee: Number(z.fee), free_over: z.free_over === null ? null : Number(z.free_over) }));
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
        if (!code)
            return { error: 'الكود مش موجود' };
    }
    const stock = Object.fromEntries(products.map(p => [p.code, p.stock]));
    const problem = P.stockProblem(items, stock);
    if (problem)
        return { error: 'الكمية المتاحة أقل من المطلوب', problem };
    const lines = items.map(i => ({ ...i, name: products.find((p) => p.code === i.code).name }));
    const t = P.totals({ lines, zone: zone || { id: 'pickup', name: 'استلام', fee: 0, free_over: null }, code });
    return { lines, totals: t, zone: zone || null, zones };
}
async function createOrder(db, body) {
    const name = String(body.name || '').trim();
    const phone = String(body.phone || '').trim();
    const address = String(body.address || '').trim();
    if (name.length < 2)
        return { status: 400, body: { error: 'اكتب الاسم' } };
    if (!P.validPhone(phone))
        return { status: 400, body: { error: 'رقم موبايل غير صحيح' } };
    if (address.length < 8)
        return { status: 400, body: { error: 'اكتب العنوان بالتفصيل' } };
    const zones = await loadZones(db);
    const zone = zones.find(z => z.id === body.zone);
    if (!zone)
        return { status: 400, body: { error: 'اختار منطقة التوصيل' } };
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        const codes = (Array.isArray(body.items) ? body.items : []).map((i) => String(i.code || ''));
        const { rows: locked } = await client.query('SELECT * FROM products WHERE code = ANY($1) FOR UPDATE', [codes]);
        const items = P.normalizeItems(body.items, locked);
        const stock = Object.fromEntries(locked.map(p => [p.code, p.stock]));
        const problem = P.stockProblem(items, stock);
        if (problem) {
            await client.query('ROLLBACK');
            return { status: 409, body: { error: 'الكمية المتاحة أقل من المطلوب', problem } };
        }
        let codeRow = null;
        if (body.code) {
            const { rows } = await client.query('SELECT * FROM codes WHERE upper(code) = upper($1)', [body.code]);
            codeRow = rows[0] || null;
            if (!codeRow) {
                await client.query('ROLLBACK');
                return { status: 400, body: { error: 'الكود مش موجود' } };
            }
        }
        const lines = items.map(i => ({ ...i, name: locked.find((p) => p.code === i.code).name }));
        const t = P.totals({ lines, zone, code: codeRow });
        if (codeRow && !t.discount_code) {
            await client.query('ROLLBACK');
            return { status: 400, body: { error: t.discount_reason } };
        }
        const ins = await client.query(`INSERT INTO orders (name, phone, address, zone_id, zone_name, subtotal, discount, discount_code, delivery, total, vat_included, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'new') RETURNING id, created_at`, [name, phone, address, zone.id, zone.name, t.subtotal, t.discount, t.discount_code, t.delivery, t.total, t.vat_included]);
        const id = ins.rows[0].id;
        const number = P.orderNumber(new Date(ins.rows[0].created_at), id);
        await client.query('UPDATE orders SET number = $1 WHERE id = $2', [number, id]);
        for (const l of lines) {
            await client.query('INSERT INTO order_items (order_id, code, name, price, qty) VALUES ($1,$2,$3,$4,$5)', [id, l.code, l.name, l.price, l.qty]);
            await client.query('UPDATE products SET stock = stock - $1 WHERE code = $2', [l.qty, l.code]);
        }
        await client.query('COMMIT');
        return { status: 201, body: { order: { id, number, ...t, zone: zone.name, name, phone, address, status: 'new', items: lines } } };
    }
    catch (e) {
        await client.query('ROLLBACK').catch(() => { });
        throw e;
    }
    finally {
        client.release();
    }
}
async function track(db, number, phone) {
    if (!number)
        return { status: 400, body: { error: 'اكتب رقم الطلب' } };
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
                items: items.rows.map((i) => ({ ...i, price: Number(i.price) }))
            }
        }
    };
}
const writeLimiter = new H.WindowLimiter(12, 60 * 1000);
// Memoised per process: the first caller creates the table, everyone after it waits on the same
// promise. A failure is not memoised, so the next request tries again.
let auditReady = null;
function ensureAuditTable(db) {
    if (!auditReady) {
        auditReady = db.query(`CREATE TABLE IF NOT EXISTS audit (
      id SERIAL PRIMARY KEY,
      ts TIMESTAMPTZ NOT NULL DEFAULT now(),
      action TEXT NOT NULL,
      request_id TEXT,
      detail JSONB
    )`).then(function () {
            return db.query('CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit(ts DESC)');
        }).catch(function (e) { auditReady = null; throw e; });
    }
    return auditReady;
}
async function handler(req, res) {
    // Count this request towards the latency and 5xx numbers /api/metrics reports.
    kit.observe(req, res);
    const rid = H.requestId(req);
    H.applyHeaders(res, req, rid);
    if (req.method === 'OPTIONS')
        return send(res, 204, {});
    const url = new URL(String(req.url || '/'), 'http://localhost');
    const path = url.pathname.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
    // Operations surface (ops/kit_node.cjs): /health, /status, /status.json and the error sink.
    // The storefront is static, so vercel.json rewrites the three GET routes to this function.
    // A rewrite lands here as /api/index, so the rewritten path travels in ?ops= and is mapped back.
    const ops = url.searchParams.get('ops');
    const opsPath = ops === 'status' ? '/status' : ops === 'statusjson' ? '/status.json'
        : ops === 'health' ? '/health' : ops === 'demo-limited' ? '/demo/limited'
            : ops === 'demo-forbidden' ? '/demo/forbidden' : ops === 'demo-rollback' ? '/demo/rollback' : ops === 'demo-video' ? '/demo/video'
                : ops === 'statussections' ? '/status-sections.json'
                    : url.pathname.replace(/\/+$/, '') || '/';
    const handled = await kit.handleRaw({ url: opsPath, method: req.method, headers: req.headers,
        on: typeof req.on === 'function' ? req.on.bind(req) : undefined }, res, { appName: 'Bazaar El-Nil', dbCheck: () => (0, db_1.getPool)().query('SELECT 1'), requestId: rid,
        demoTxn: () => (0, demo_probe_1.rollbackProbe)((0, db_1.getPool)()) });
    if (handled)
        return;
    let db;
    try {
        db = (0, db_1.getPool)();
        if (req.method === 'POST') {
            const gate = writeLimiter.check(H.clientKey(req));
            if (!gate.ok) {
                res.setHeader('Retry-After', String(gate.retryAfter));
                return send(res, 429, { error: 'عدد المحاولات كبير، استنى ' + gate.retryAfter + ' ثانية وجرب تاني' });
            }
        }
        if (path === '/catalog' && req.method === 'GET') {
            // The four reads behind the catalogue go out together instead of one after another.
            const [products, zones, ratesRes, codesRes] = await Promise.all([
                loadProducts(db),
                loadZones(db),
                db.query("SELECT value FROM settings WHERE key = 'rates'"),
                db.query('SELECT code, kind, value, min_basket, expires_at FROM codes WHERE active ORDER BY code'),
            ]);
            const rates = ratesRes.rows[0];
            const codes = codesRes.rows;
            return cachedJson(req, res, {
                products: products.map((p) => ({
                    code: p.code, name: p.name, name_ar: p.name_ar, brand: p.brand, quantity: p.quantity,
                    image_url: p.image_url, category: p.category, nutriscore: p.nutriscore,
                    price: Number(p.price_egp), stock: p.stock,
                    price_eur: Number(p.price_eur), price_date: p.price_date, shop: p.shop, city: p.city,
                    observations: p.observations
                })),
                categories: [...new Set(products.map((p) => p.category))],
                zones, codes, rates: rates ? rates.value : null
            });
        }
        if (path === '/product' && req.method === 'GET') {
            const code = url.searchParams.get('code');
            const { rows } = await db.query('SELECT * FROM products WHERE code = $1', [code]);
            if (!rows[0])
                return send(res, 404, { error: 'منتج غير موجود' });
            const p = rows[0];
            const related = await db.query('SELECT code, name, image_url, price_egp FROM products WHERE category = $1 AND code <> $2 ORDER BY random() LIMIT 3', [p.category, p.code]);
            return send(res, 200, {
                product: { ...p, price_egp: Number(p.price_egp), price_eur: Number(p.price_eur) },
                related: related.rows.map((r) => ({ ...r, price_egp: Number(r.price_egp) }))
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
            // One row per change, written after it succeeded: the status page points at /audit as the
            // proof that the log exists, so it has to be readable by anyone, not just written.
            if (r.status < 400) {
                await ensureAuditTable(db).catch(function () { });
                db.query('INSERT INTO audit (action, request_id, detail) VALUES ($1,$2,$3)', ['POST /api/orders', rid, JSON.stringify({ order: r.body && r.body.number ? r.body.number : null })])
                    .catch(function () { }); // a log that fails must never fail the order
            }
            return send(res, r.status, r.body);
        }
        // The audit table is created here, once per process, instead of only in scripts/init-db.js:
        // that script runs by hand, so a database seeded before the table existed answered 500 on
        // /api/audit for everyone. CREATE TABLE IF NOT EXISTS costs one round trip on a cold start.
        if (path === '/audit' && req.method === 'GET') {
            // Audit rows carry IP addresses and request ids: not public. Fail closed when no key is set.
            const key = process.env.AUDIT_KEY;
            if (!key)
                return send(res, 503, { error: 'the audit log is not exposed: AUDIT_KEY is not configured on this deployment' });
            const sent = String(req.headers['x-audit-key'] || '');
            if (sent.length !== key.length || !node_crypto_1.default.timingSafeEqual(Buffer.from(sent), Buffer.from(key))) {
                return send(res, 401, { error: 'audit log requires the x-audit-key header' });
            }
            await ensureAuditTable(db);
            const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 25, 1), 100);
            const { rows } = await db.query('SELECT id, ts, action, request_id FROM audit ORDER BY ts DESC LIMIT $1', [limit]);
            return send(res, 200, { count: rows.length, rows: rows });
        }
        if (path === '/orders' && req.method === 'GET') {
            const r = await track(db, url.searchParams.get('number'), url.searchParams.get('phone'));
            return send(res, r.status, r.body);
        }
        return send(res, 404, { error: 'not found' });
    }
    catch (e) {
        const err = e;
        const status = err.status || 500;
        if (status === 500) {
            console.error('[' + rid + '] ' + req.method + ' ' + (req.url || '') + ' ' + (err.stack || err));
            return send(res, 500, { error: 'حصل خطأ في السيرفر، جرب تاني (رقم الطلب: ' + rid + ')' });
        }
        return send(res, status, { error: err.message });
    }
}
module.exports = Object.assign(handler, {
    ensureAuditTable,
    __resetAuditCache: function __resetAuditCache() { auditReady = null; }
});
