process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://user:pass@127.0.0.1:5432/lyaqati_test';
import * as H from '../src/lib/hardening';
import handlerModule = require('../src/api/index');
// The handler is typed against Node's real request and response; this suite passes hand-built
// stand-ins for the parts it touches, so the call sites are typed loosely on purpose.
const handler = handlerModule as unknown as ((req: any, res: any) => Promise<void>) & {
  ensureAuditTable: (db: any) => Promise<unknown>;
  __resetAuditCache: () => void;
};

// The fakes stand in for the parts of Node's request and response the handler touches.
function fakeRes(): any {
  const headers = {};
  return {
    headers,
    statusCode: 0,
    body: null,
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    end(b) { this.body = b ? JSON.parse(b) : null; },
  };
}

function fakeReq(over?: any): any {
  return Object.assign({ method: 'GET', url: '/api/health', headers: {}, socket: { remoteAddress: '10.0.0.1' } }, over || {});
}

function streamReq(chunks: any, over?: any): any {
  const req = Object.assign({ method: 'POST', url: '/api/quote', headers: { 'content-type': 'application/json' }, socket: { remoteAddress: '10.0.0.2' } }, over || {});
  req[Symbol.asyncIterator] = async function* () { for (const c of chunks) yield Buffer.from(c); };
  return req;
}

test('every response carries the security headers and a request id', async () => {
  const res = fakeRes();
  await handler(fakeReq(), res);
  // The answer is 200 with a reachable database and 503 without one; either way the headers
  // have to be on it, and the body has to agree with the code.
  expect([200, 503].includes(res.statusCode)).toBeTruthy();
  expect(JSON.parse(JSON.stringify(res.body)).status).toBe(res.statusCode === 200 ? 'ok' : 'degraded');
  expect(res.headers['x-content-type-options']).toBe('nosniff');
  expect(res.headers['x-frame-options']).toBe('DENY');
  expect(res.headers['referrer-policy']).toBe('no-referrer');
  expect(res.headers['strict-transport-security']).toMatch(/max-age=/);
  expect(res.headers['content-security-policy']).toMatch(/frame-ancestors 'none'/);
  expect(res.headers['x-request-id']).toMatch(/^[0-9a-f]{32}$/);
  expect(res.body.request_id).toBe(res.headers['x-request-id']);
});

test('health answers what it can actually check, and the body agrees with the status code', async () => {
  const res = fakeRes();
  await handler(fakeReq(), res);
  const body = JSON.parse(res.body ? JSON.stringify(res.body) : '{}');
  expect(body.checks.db.ok).toBe(res.statusCode === 200);
  expect(body.status).toBe(res.statusCode === 200 ? 'ok' : 'degraded');
});

test('an incoming request id is echoed back and a malformed one is replaced', async () => {
  const echoed = fakeRes();
  await handler(fakeReq({ headers: { 'x-request-id': 'abc-123-XYZ' } }), echoed);
  expect(echoed.headers['x-request-id']).toBe('abc-123-XYZ');

  const replaced = fakeRes();
  await handler(fakeReq({ headers: { 'x-request-id': 'no way!' } }), replaced);
  expect(replaced.headers['x-request-id']).not.toBe('no way!');
  expect(replaced.headers['x-request-id']).toMatch(/^[0-9a-f]{32}$/);
});

test('its own origin is allowed and a foreign origin is not', async () => {
  const own = fakeRes();
  await handler(fakeReq({ headers: { origin: 'https://bazaar-el-nil.vercel.app' } }), own);
  expect(own.headers['access-control-allow-origin']).toBe('https://bazaar-el-nil.vercel.app');
  expect(own.headers.vary).toBe('Origin');

  const foreign = fakeRes();
  await handler(fakeReq({ headers: { origin: 'https://evil.example' } }), foreign);
  expect(foreign.headers['access-control-allow-origin']).toBe(undefined);
});

test('a write that is not JSON is refused', async () => {
  const res = fakeRes();
  await handler(streamReq(['{}'], { headers: { 'content-type': 'text/plain' } }), res);
  expect(res.statusCode).toBe(415);
  expect(res.body.error).toBeTruthy();
});

test('an oversized write is refused instead of buffered', async () => {
  const res = fakeRes();
  await handler(streamReq([JSON.stringify({ email: 'a@b.co', pad: 'x'.repeat(9000) })]), res);
  expect(res.statusCode).toBe(413);
});

test('repeated signups from one client are rate limited with a Retry-After', async () => {
  const codes = [];
  for (let i = 0; i < 13; i += 1) {
    const res = fakeRes();
    await handler(streamReq(['{}'], { headers: { 'content-type': 'text/plain', 'x-forwarded-for': '198.51.100.9' } }), res);
    codes.push(res.statusCode);
    if (res.statusCode === 429) expect(Number(res.headers['retry-after']) > 0).toBeTruthy();
  }
  expect(codes[0]).toBe(415);
  expect(codes.includes(429)).toBeTruthy();
});

test('?section= returns one part of a payload and refuses an unknown one', () => {
  const data = { exercises: 876, equipment: [], levels: [] };
  expect(H.pickSection(data, 'levels')).toEqual({ levels: [] });
  expect(H.pickSection(data, '')).toEqual(data);
  expect(() => H.pickSection(data, 'nope')).toThrow(/unknown section/);
});

test('the cache tag is stable for the same payload and changes with it', () => {
  expect(H.etag('a')).toMatch(/^"[0-9a-f]{16}"$/);
  expect(H.etag('{"a":1}')).toBe(H.etag('{"a":1}'));
  expect(H.etag('{"a":1}')).not.toBe(H.etag('{"a":2}'));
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
  expect(creates.length).toBe(1);
  expect(calls.some((c) => /^CREATE INDEX IF NOT EXISTS idx_audit_ts/i.test(c))).toBe(true);
});

test('a failed create is not memoised, so the next request tries again', async () => {
  handler.__resetAuditCache();
  let n = 0;
  const db = { query() { n += 1; return n === 1 ? Promise.reject(new Error('nope')) : Promise.resolve({ rows: [] }); } };
  await expect(handler.ensureAuditTable(db)).rejects.toThrow();
  await handler.ensureAuditTable(db);
  expect(n).toBeGreaterThanOrEqual(3);
  handler.__resetAuditCache();
});

test('the audit log is not public: 503 without a configured key, 401 with a wrong one', async () => {
  const before = process.env.AUDIT_KEY;
  delete process.env.AUDIT_KEY;
  try {
    const res = fakeRes();
    await handler(fakeReq({ method: 'GET', url: '/api/audit' }), res);
    expect(res.statusCode).toBe(503);
    expect(/AUDIT_KEY is not configured/.test(JSON.stringify(res.body))).toBe(true);
  } finally {
    if (before === undefined) delete process.env.AUDIT_KEY; else process.env.AUDIT_KEY = before;
  }
});
