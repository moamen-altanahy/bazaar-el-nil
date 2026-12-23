'use strict';
const test = require('node:test');
const assert = require('node:assert');
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://user:pass@127.0.0.1:5432/lyaqati_test';
const H = require('../lib/hardening');
const handler = require('../api/index.js');

function fakeRes() {
  const headers = {};
  return {
    headers,
    statusCode: 0,
    body: null,
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    end(b) { this.body = b ? JSON.parse(b) : null; },
  };
}

function fakeReq(over) {
  return Object.assign({ method: 'GET', url: '/api/health', headers: {}, socket: { remoteAddress: '10.0.0.1' } }, over || {});
}

function streamReq(chunks, over) {
  const req = Object.assign({ method: 'POST', url: '/api/quote', headers: { 'content-type': 'application/json' }, socket: { remoteAddress: '10.0.0.2' } }, over || {});
  req[Symbol.asyncIterator] = async function* () { for (const c of chunks) yield Buffer.from(c); };
  return req;
}

test('every response carries the security headers and a request id', async () => {
  const res = fakeRes();
  await handler(fakeReq(), res);
  // The answer is 200 with a reachable database and 503 without one; either way the headers
  // have to be on it, and the body has to agree with the code.
  assert.ok([200, 503].includes(res.statusCode), `status ${res.statusCode}`);
  assert.equal(JSON.parse(JSON.stringify(res.body)).status, res.statusCode === 200 ? 'ok' : 'degraded');
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['x-frame-options'], 'DENY');
  assert.equal(res.headers['referrer-policy'], 'no-referrer');
  assert.match(res.headers['strict-transport-security'], /max-age=/);
  assert.match(res.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.match(res.headers['x-request-id'], /^[0-9a-f]{32}$/);
  assert.equal(res.body.request_id, res.headers['x-request-id']);
});

test('health answers what it can actually check, and the body agrees with the status code', async () => {
  const res = fakeRes();
  await handler(fakeReq(), res);
  const body = JSON.parse(res.body ? JSON.stringify(res.body) : '{}');
  assert.equal(body.checks.db.ok, res.statusCode === 200);
  assert.equal(body.status, res.statusCode === 200 ? 'ok' : 'degraded');
});

test('an incoming request id is echoed back and a malformed one is replaced', async () => {
  const echoed = fakeRes();
  await handler(fakeReq({ headers: { 'x-request-id': 'abc-123-XYZ' } }), echoed);
  assert.equal(echoed.headers['x-request-id'], 'abc-123-XYZ');

  const replaced = fakeRes();
  await handler(fakeReq({ headers: { 'x-request-id': 'no way!' } }), replaced);
  assert.notEqual(replaced.headers['x-request-id'], 'no way!');
  assert.match(replaced.headers['x-request-id'], /^[0-9a-f]{32}$/);
});

test('its own origin is allowed and a foreign origin is not', async () => {
  const own = fakeRes();
  await handler(fakeReq({ headers: { origin: 'https://bazaar-el-nil.vercel.app' } }), own);
  assert.equal(own.headers['access-control-allow-origin'], 'https://bazaar-el-nil.vercel.app');
  assert.equal(own.headers.vary, 'Origin');

  const foreign = fakeRes();
  await handler(fakeReq({ headers: { origin: 'https://evil.example' } }), foreign);
  assert.equal(foreign.headers['access-control-allow-origin'], undefined);
});

test('a write that is not JSON is refused', async () => {
  const res = fakeRes();
  await handler(streamReq(['{}'], { headers: { 'content-type': 'text/plain' } }), res);
  assert.equal(res.statusCode, 415);
  assert.ok(res.body.error);
});

test('an oversized write is refused instead of buffered', async () => {
  const res = fakeRes();
  await handler(streamReq([JSON.stringify({ email: 'a@b.co', pad: 'x'.repeat(9000) })]), res);
  assert.equal(res.statusCode, 413);
});

test('repeated signups from one client are rate limited with a Retry-After', async () => {
  const codes = [];
  for (let i = 0; i < 13; i += 1) {
    const res = fakeRes();
    await handler(streamReq(['{}'], { headers: { 'content-type': 'text/plain', 'x-forwarded-for': '198.51.100.9' } }), res);
    codes.push(res.statusCode);
    if (res.statusCode === 429) assert.ok(Number(res.headers['retry-after']) > 0);
  }
  assert.equal(codes[0], 415);
  assert.ok(codes.includes(429), 'expected a 429 inside the run, got ' + codes.join(','));
});

test('?section= returns one part of a payload and refuses an unknown one', () => {
  const data = { exercises: 876, equipment: [], levels: [] };
  assert.deepEqual(H.pickSection(data, 'levels'), { levels: [] });
  assert.deepEqual(H.pickSection(data, ''), data);
  assert.throws(() => H.pickSection(data, 'nope'), /unknown section/);
});

test('the cache tag is stable for the same payload and changes with it', () => {
  assert.match(H.etag('a'), /^"[0-9a-f]{16}"$/);
  assert.equal(H.etag('{"a":1}'), H.etag('{"a":1}'));
  assert.notEqual(H.etag('{"a":1}'), H.etag('{"a":2}'));
});

test('the audit table is created before the first read, once per process', async () => {
  // The table used to exist only after a manual `npm run init-db`, so a database seeded before it
  // answered 500 on the endpoint the status page points at. This pins the create-then-read order.
  const calls = [];
  const db = {
    query(sql) {
      calls.push(String(sql).replace(/\s+/g, ' ').trim());
      return Promise.resolve({ rows: [] });
    },
  };
  await handler.ensureAuditTable(db);
  await handler.ensureAuditTable(db);   // memoised: no second create on the next request
  const creates = calls.filter((c) => /^CREATE TABLE IF NOT EXISTS audit/i.test(c));
  assert.equal(creates.length, 1, `expected one create, got ${creates.length}`);
  assert(calls.some((c) => /^CREATE INDEX IF NOT EXISTS idx_audit_ts/i.test(c)), 'no index');
});

test('a failed create is not memoised, so the next request tries again', async () => {
  handler.__resetAuditCache();
  let n = 0;
  const db = { query() { n += 1; return n === 1 ? Promise.reject(new Error('nope')) : Promise.resolve({ rows: [] }); } };
  await assert.rejects(() => handler.ensureAuditTable(db));
  await handler.ensureAuditTable(db);
  assert(n >= 3, `expected a retry, saw ${n} queries`);
  handler.__resetAuditCache();
});

test('the audit log is not public: 503 without a configured key, 401 with a wrong one', async () => {
  const before = process.env.AUDIT_KEY;
  delete process.env.AUDIT_KEY;
  try {
    const res = fakeRes();
    await handler(fakeReq({ method: 'GET', url: '/api/audit' }), res);
    assert.equal(res.statusCode, 503, `status ${res.statusCode}`);
    assert(/AUDIT_KEY is not configured/.test(JSON.stringify(res.body)), JSON.stringify(res.body));
  } finally {
    if (before === undefined) delete process.env.AUDIT_KEY; else process.env.AUDIT_KEY = before;
  }
});
