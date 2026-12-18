// Local server: the same handler Vercel runs, plus static files.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const handler = require('./api/index');

const STATIC = { '/': 'index.html', '/ui.js': 'ui.js', '/styles.css': 'styles.css' };
const PORT = process.env.PORT || 3000;

// The three operations paths are rewritten to the function on Vercel (see vercel.json);
// locally the same routes have to reach the same handler.
const OPS = ['/health', '/status', '/status.json'];

http.createServer((req, res) => {
  const pathOnly = req.url.split('?')[0].replace(/\/+$/, '') || '/';
  if (req.url.startsWith('/api/') || OPS.includes(pathOnly)) return handler(req, res);
  const file = STATIC[req.url.split('?')[0]];
  if (!file) { res.statusCode = 404; return res.end('not found'); }
  const type = file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html';
  res.setHeader('Content-Type', type + '; charset=utf-8');
  fs.createReadStream(path.join(__dirname, file)).pipe(res);
}).listen(PORT, () => console.log('bazaar on http://localhost:' + PORT));
