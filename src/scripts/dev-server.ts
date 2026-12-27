// Local server: the same handler Vercel runs, plus static files.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import type { ApiRequest, ApiResponse } from '../lib/http';
import handler = require('../api/index');

const STATIC: Record<string, string> = {
  '/': 'index.html', '/ui.js': 'ui.js', '/styles.css': 'styles.css',
  '/demo/video': 'docs/walkthrough-video.mp4'
};
const PORT = process.env.PORT || 3000;

// The three operations paths are rewritten to the function on Vercel (see vercel.json);
// locally the same routes have to reach the same handler.
const OPS = ['/health', '/status', '/status.json'];

http.createServer((req, res) => {
  const url = String(req.url || '/');
  const pathOnly = url.split('?')[0].replace(/\/+$/, '') || '/';
  if (url.startsWith('/api/') || OPS.includes(pathOnly)) return handler(req as ApiRequest, res as ApiResponse);
  const file = STATIC[url.split('?')[0]];
  if (!file) { res.statusCode = 404; res.setHeader('Content-Type', 'application/json; charset=utf-8'); return res.end('{"error":"not found"}'); }
  const full = path.join(__dirname, '..', 'public', file);
  if (!fs.existsSync(full)) {
    // Never leave the request hanging because a file the deployment did not bundle is missing:
    // answer, and say what was missing.
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: 'the deployment is missing a static file', missing: file }));
  }
  const type = file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css'
    : file.endsWith('.mp4') ? 'video/mp4' : 'text/html';
  res.setHeader('Content-Type', type + '; charset=utf-8');
  const stream = fs.createReadStream(full);
  stream.on('error', () => { res.statusCode = 500; res.end('{"error":"could not read the file"}'); });
  stream.pipe(res);
}).listen(PORT, () => console.log('bazaar on http://localhost:' + PORT));
