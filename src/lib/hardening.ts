// Request plumbing for the API: one place that sets the headers every response carries,
// hands out a request id, keeps one JSON error shape, and limits the writes.
import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const MAX_BODY_BYTES = 8 * 1024;

export const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
};

// The UI is served from the same origin, so the API only answers its own origin.
export const ALLOWED_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$|^https:\/\/bazaar-el-nil\.vercel\.app$|^https:\/\/moamen-altanahy\.github\.io$/;

export interface RequestLike {
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
  method?: string;
  url?: string;
}
export interface LimiterResult { ok: boolean; retryAfter: number }
export type StatusError = Error & { status?: number };

function header(req: RequestLike | undefined, name: string): string {
  const bag = (req && req.headers) || {};
  const value = bag[name] !== undefined ? bag[name] : bag[name.toLowerCase()];
  if (Array.isArray(value)) return value[0] || '';
  return typeof value === 'string' ? value : '';
}

export function requestId(req?: RequestLike): string {
  const given = header(req, 'x-request-id');
  if (given && /^[A-Za-z0-9._-]{6,64}$/.test(given)) return given;
  return crypto.randomBytes(16).toString('hex');
}

export function clientKey(req?: RequestLike): string {
  const fwd = header(req, 'x-forwarded-for');
  return (fwd && fwd.split(',')[0].trim()) || (req && req.socket && req.socket.remoteAddress) || 'unknown';
}

export function applyHeaders(res: ServerResponse, req: RequestLike | undefined, rid: string): void {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  res.setHeader('X-Request-ID', rid);
  res.setHeader('Vary', 'Origin');
  const origin = header(req, 'origin');
  if (ALLOWED_ORIGIN.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Request-ID, X-Staff-Key');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  }
}

export class WindowLimiter {
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly hits: Map<string, { start: number; count: number }>;

  constructor(limit: number, windowMs: number) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.hits = new Map();
  }

  check(key: string): LimiterResult {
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

// ?section= returns one part of a payload instead of the whole of it.
export function pickSection<T extends Record<string, unknown>>(data: T, section?: string | null): Record<string, unknown> {
  if (!section) return data;
  if (!Object.prototype.hasOwnProperty.call(data, section)) {
    const err = new Error('unknown section; available: ' + Object.keys(data).sort().join(', ')) as StatusError;
    err.status = 400;
    throw err;
  }
  return { [section]: data[section] };
}

export function etag(body: unknown): string {
  return '"' + crypto.createHash('sha1').update(String(body)).digest('hex').slice(0, 16) + '"';
}

// A booking form never needs more than a few hundred bytes; anything bigger is refused
// before it is buffered in memory.
export async function readBodyLimited(req: AsyncIterable<Buffer | string>, maxBytes?: number): Promise<string> {
  const limit = maxBytes || MAX_BODY_BYTES;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > limit) {
      const err = new Error('body too large') as StatusError;
      err.status = 413;
      throw err;
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export type { IncomingMessage, ServerResponse };
