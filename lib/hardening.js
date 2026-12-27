"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WindowLimiter = exports.ALLOWED_ORIGIN = exports.SECURITY_HEADERS = exports.MAX_BODY_BYTES = void 0;
exports.requestId = requestId;
exports.clientKey = clientKey;
exports.applyHeaders = applyHeaders;
exports.pickSection = pickSection;
exports.etag = etag;
exports.readBodyLimited = readBodyLimited;
// Request plumbing for the API: one place that sets the headers every response carries,
// hands out a request id, keeps one JSON error shape, and limits the writes.
const node_crypto_1 = __importDefault(require("node:crypto"));
exports.MAX_BODY_BYTES = 8 * 1024;
exports.SECURITY_HEADERS = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
};
// The UI is served from the same origin, so the API only answers its own origin.
exports.ALLOWED_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$|^https:\/\/bazaar-el-nil\.vercel\.app$|^https:\/\/moamen-altanahy\.github\.io$/;
function header(req, name) {
    const bag = (req && req.headers) || {};
    const value = bag[name] !== undefined ? bag[name] : bag[name.toLowerCase()];
    if (Array.isArray(value))
        return value[0] || '';
    return typeof value === 'string' ? value : '';
}
function requestId(req) {
    const given = header(req, 'x-request-id');
    if (given && /^[A-Za-z0-9._-]{6,64}$/.test(given))
        return given;
    return node_crypto_1.default.randomBytes(16).toString('hex');
}
function clientKey(req) {
    const fwd = header(req, 'x-forwarded-for');
    return (fwd && fwd.split(',')[0].trim()) || (req && req.socket && req.socket.remoteAddress) || 'unknown';
}
function applyHeaders(res, req, rid) {
    for (const [k, v] of Object.entries(exports.SECURITY_HEADERS))
        res.setHeader(k, v);
    res.setHeader('X-Request-ID', rid);
    res.setHeader('Vary', 'Origin');
    const origin = header(req, 'origin');
    if (exports.ALLOWED_ORIGIN.test(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Request-ID, X-Staff-Key');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    }
}
class WindowLimiter {
    limit;
    windowMs;
    hits;
    constructor(limit, windowMs) {
        this.limit = limit;
        this.windowMs = windowMs;
        this.hits = new Map();
    }
    check(key) {
        const now = Date.now();
        const entry = this.hits.get(key);
        if (!entry || now - entry.start >= this.windowMs) {
            this.hits.set(key, { start: now, count: 1 });
            return { ok: true, retryAfter: 0 };
        }
        if (entry.count >= this.limit) {
            return { ok: false, retryAfter: Math.ceil((this.windowMs - (now - entry.start)) / 1000) };
        }
        entry.count += 1;
        return { ok: true, retryAfter: 0 };
    }
}
exports.WindowLimiter = WindowLimiter;
// ?section= returns one part of a payload instead of the whole of it.
function pickSection(data, section) {
    if (!section)
        return data;
    if (!Object.prototype.hasOwnProperty.call(data, section)) {
        const err = new Error('unknown section; available: ' + Object.keys(data).sort().join(', '));
        err.status = 400;
        throw err;
    }
    return { [section]: data[section] };
}
function etag(body) {
    return '"' + node_crypto_1.default.createHash('sha1').update(String(body)).digest('hex').slice(0, 16) + '"';
}
// A booking form never needs more than a few hundred bytes; anything bigger is refused
// before it is buffered in memory.
async function readBodyLimited(req, maxBytes) {
    const limit = maxBytes || exports.MAX_BODY_BYTES;
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += buf.length;
        if (size > limit) {
            const err = new Error('body too large');
            err.status = 413;
            throw err;
        }
        chunks.push(buf);
    }
    return Buffer.concat(chunks).toString('utf8');
}
