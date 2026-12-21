// The operations surface against a real PostgreSQL: health, status page, numbers file, error sink.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { startDb } = require('./pg');

let db, server, base, handler;

before(async () => {
    db = await startDb();
    handler = require('../api/index.js');
    server = http.createServer((req, res) => handler(req, res));
    await new Promise((r) => server.listen(0, r));
    base = 'http://127.0.0.1:' + server.address().port;
});

after(async () => {
    if (server.closeAllConnections) server.closeAllConnections();
    await new Promise((r) => server.close(r));
    try { await require('../lib/db').getPool().end(); } catch (e) { /* the pool may never have opened */ }
    try { await db.stop(); } catch (e) { /* the throwaway database is gone either way */ }
});

const get = async (p, headers) => {
    const r = await fetch(base + p, { headers: headers || {} });
    return { status: r.status, headers: r.headers, text: await r.text() };
};

test('health answers 200 without a login and reports the database', async () => {
    const r = await get('/health');
    assert.equal(r.status, 200);
    const body = JSON.parse(r.text);
    assert.equal(body.status, 'ok');
    assert.equal(body.checks.db.ok, true);
});

test('health returns the request id it was given', async () => {
    const r = await get('/health', { 'x-request-id': 'bazaar-trace-1234' });
    assert.equal(r.headers.get('x-request-id'), 'bazaar-trace-1234');
});

test('status.json is served as JSON', async () => {
    const r = await get('/status.json');
    assert.equal(r.status, 200);
    // The endpoint reads the branch at request time and falls back to the baked copy, so the body
    // is either the run's numbers or the file written at build time. Both are the status file.
    const body = JSON.parse(r.text);
    assert.ok('tests' in body || 'generated' in body, 'status.json carries the numbers or says it has none yet');
});

test('the status page renders', async () => {
    const r = await get('/status');
    assert.equal(r.status, 200);
    assert.match(r.text, /Production status/);
});

test('the error sink stores a report and refuses an empty one', async () => {
    const ok = await fetch(base + '/api/errors', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: 'unit test error', url: 'http://x/' }),
    });
    assert.equal(ok.status, 200);
    const empty = await fetch(base + '/api/errors', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
    });
    assert.equal(empty.status, 400);
    const summary = JSON.parse((await get('/api/errors/summary')).text);
    assert.ok(summary.count >= 1);
});

test('the catalogue still answers from the database', async () => {
    const r = await get('/api/catalog');
    assert.equal(r.status, 200);
    const body = JSON.parse(r.text);
    assert.ok(Array.isArray(body.products) || Array.isArray(body.items) || body.catalog);
});

test('a quote is computed on the server from the catalogue', async () => {
    const catalog = JSON.parse((await get('/api/catalog')).text);
    const products = catalog.products || catalog.items || catalog.catalog;
    const code = products[0].code;
    const r = await fetch(base + '/api/quote', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ items: [{ code, qty: 2 }], zone: 'mohandessin' }),
    });
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.ok(body.totals && typeof body.totals.total === 'number');
});

test('an order with no items is refused and tracking an unknown order is a 404', async () => {
    const bad = await fetch(base + '/api/orders', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ items: [], zone: 'mohandessin', customer: 'E2E', phone: '01000000000' }),
    });
    assert.ok([400, 422].includes(bad.status), `status ${bad.status}`);
    const missing = await get('/api/orders?number=NOPE-123&phone=01000000000');
    assert.equal(missing.status, 404);
});
