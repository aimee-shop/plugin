// Serves the browser fixtures on fixed loopback ports for cases 06 and 07.
// 127.0.0.1:47310 pages (/gated/* answers 401), localhost:47311 CORS stylesheet,
// localhost:47312 stylesheet without CORS. Usage: node serve-fixtures.mjs <fixtures/browser>
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const fx = process.argv[2];
function serve(port, dir, headers, rewrite) {
  createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    if (path.startsWith('/gated/')) { res.writeHead(401, { 'content-type': 'text/html', 'www-authenticate': 'Basic realm="store"' }); res.end('<h1>Sign in required</h1>'); return; }
    try {
      let body = readFileSync(join(dir, path.slice(1)), 'utf8');
      if (rewrite) body = rewrite(body);
      res.writeHead(200, { 'content-type': path.endsWith('.css') ? 'text/css' : 'text/html', ...headers });
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  }).listen(port, '127.0.0.1');
}
serve(47311, join(fx, 'cdn-cors'), { 'access-control-allow-origin': '*' });
serve(47312, join(fx, 'cdn-closed'), {});
serve(47310, join(fx, 'site'), {}, b => b.replace('__CORS_PORT__', '47311').replace('__CLOSED_PORT__', '47312'));
console.log('fixtures on 47310-47312');
