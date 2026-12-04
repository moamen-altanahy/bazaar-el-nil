// Local server: the same handler Vercel runs, plus static files.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const handler = require('./api/index');

const STATIC = { '/': 'index.html', '/ui.js': 'ui.js', '/styles.css': 'styles.css' };
const PORT = process.env.PORT || 3000;

http.createServer((req, res) => {
  if (req.url.startsWith('/api/')) return handler(req, res);
  const file = STATIC[req.url.split('?')[0]];
  if (!file) { res.statusCode = 404; return res.end('not found'); }
  const type = file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html';
  res.setHeader('Content-Type', type + '; charset=utf-8');
  fs.createReadStream(path.join(__dirname, file)).pipe(res);
}).listen(PORT, () => console.log('bazaar on http://localhost:' + PORT));
