// The operations surface against a real PostgreSQL: health, status page, numbers file, error sink.
import http from 'node:http';
import { startDb } from './pg';

let db: any, server: any, base: string, handler: any;

beforeAll(async () => {
    db = await startDb();
    handler = require('../src/api/index');
    server = http.createServer((req, res) => handler(req, res));
    await new Promise((r) => server.listen(0, r));
    base = 'http://127.0.0.1:' + server.address().port;
});

afterAll(async () => {
    if (server.closeAllConnections) server.closeAllConnections();
    await new Promise((r) => server.close(r));
    try { await require('../src/lib/db').getPool().end(); } catch (e) { /* the pool may never have opened */ }
    try { await db.stop(); } catch (e) { /* the throwaway database is gone either way */ }
});

const get = async (p: string, headers?: Record<string, string>) => {
    const r = await fetch(base + p, { headers: headers || {} });
    return { status: r.status, headers: r.headers, text: await r.text() };
};

test('health answers 200 without a login and reports the database', async () => {
    const r = await get('/health');
    expect(r.status).toBe(200);
    const body = JSON.parse(r.text);
    expect(body.status).toBe('ok');
    expect(body.checks.db.ok).toBe(true);
});

test('health returns the request id it was given', async () => {
    const r = await get('/health', { 'x-request-id': 'bazaar-trace-1234' });
    expect(r.headers.get('x-request-id')).toBe('bazaar-trace-1234');
});

test('status.json is served as JSON', async () => {
    const r = await get('/status.json');
    expect(r.status).toBe(200);
    // The endpoint reads the branch at request time and falls back to the baked copy, so the body
    // is either the run's numbers or the file written at build time. Both are the status file.
    const body = JSON.parse(r.text);
    expect('tests' in body || 'generated' in body).toBeTruthy();
});

test('the status page renders', async () => {
    const r = await get('/status');
    expect(r.status).toBe(200);
    expect(r.text).toMatch(/Production status/);
});

test('the error sink stores a report and refuses an empty one', async () => {
    const ok = await fetch(base + '/api/errors', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: 'unit test error', url: 'http://x/' }),
    });
    expect(ok.status).toBe(200);
    const empty = await fetch(base + '/api/errors', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
    });
    expect(empty.status).toBe(400);
    const summary = JSON.parse((await get('/api/errors/summary')).text);
    expect(summary.count >= 1).toBeTruthy();
});

test('the catalogue still answers from the database', async () => {
    const r = await get('/api/catalog');
    expect(r.status).toBe(200);
    const body = JSON.parse(r.text);
    expect(Array.isArray(body.products) || Array.isArray(body.items) || body.catalog).toBeTruthy();
});

test('a quote is computed on the server from the catalogue', async () => {
    const catalog = JSON.parse((await get('/api/catalog')).text);
    const products = catalog.products || catalog.items || catalog.catalog;
    const code = products[0].code;
    const r = await fetch(base + '/api/quote', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ items: [{ code, qty: 2 }], zone: 'mohandessin' }),
    });
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.totals && typeof body.totals.total === 'number').toBeTruthy();
});

test('an order with no items is refused and tracking an unknown order is a 404', async () => {
    const bad = await fetch(base + '/api/orders', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ items: [], zone: 'mohandessin', customer: 'E2E', phone: '01000000000' }),
    });
    expect([400, 422].includes(bad.status)).toBeTruthy();
    const missing = await get('/api/orders?number=NOPE-123&phone=01000000000');
    expect(missing.status).toBe(404);
});
