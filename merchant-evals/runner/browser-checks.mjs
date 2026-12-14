// Deterministic browser checks for case 06 against a pinned inspector build.
// Usage: node browser-checks.mjs <mcpb-extracted-dir> <fixtures-browser-dir> <out.json> <build-label>
// Serves fixture pages on 127.0.0.1 and stylesheets on localhost (cross-origin),
// drives the inspector over MCP stdio and records sanitized results only.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
const SDK = process.env.MCP_SDK_DIR;
const { Client } = await import(join(SDK, 'dist/esm/client/index.js'));
const { StdioClientTransport } = await import(join(SDK, 'dist/esm/client/stdio.js'));
const [mcpbDir, fx, out, build] = process.argv.slice(2);

function serve(dir, headers, rewrite) {
  return new Promise(resolve => {
    const s = createServer((req, res) => {
      const name = new URL(req.url, 'http://x').pathname.slice(1);
      try {
        let body = readFileSync(join(dir, name), 'utf8');
        if (rewrite) body = rewrite(body);
        res.writeHead(200, { 'content-type': name.endsWith('.css') ? 'text/css' : 'text/html', ...headers });
        res.end(body);
      } catch { res.writeHead(404); res.end(); }
    });
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
}
const cors = await serve(join(fx, 'cdn-cors'), { 'access-control-allow-origin': '*' });
const closed = await serve(join(fx, 'cdn-closed'), {});
const site = await serve(join(fx, 'site'), {}, b => b.replace('__CORS_PORT__', cors.address().port).replace('__CLOSED_PORT__', closed.address().port));
const base = `http://127.0.0.1:${site.address().port}`;

const client = new Client({ name: 'merchant-baseline-checks', version: '1.0.0' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(mcpbDir, 'server/index.cjs')], stderr: 'ignore' }));
const tools = (await client.listTools()).tools.map(t => t.name).sort();
const call = async (name, args) => {
  const t0 = Date.now();
  const r = await client.callTool({ name, arguments: args });
  const text = r.content?.map(c => c.text ?? '').join('') ?? '';
  let body; try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 400) }; }
  return { ms: Date.now() - t0, isError: !!r.isError, body };
};
const BORDER = ['border-top-width','border-right-width','border-bottom-width','border-left-width',
  'border-top-style','border-right-style','border-bottom-style','border-left-style',
  'border-top-color','border-right-color','border-bottom-color','border-left-color',
  'border-top-left-radius','border-top-right-radius','border-bottom-right-radius','border-bottom-left-radius'];
const card = '.category-grid > .category-card:nth-child(1)';
const results = {};
const widths = [390, 1280];

results.inspectBorders = await call('inspect', { url: base + '/target.html', region: card, widths, include: BORDER });
results.inspectBordersReference = await call('inspect', { url: base + '/reference.html', region: card, widths, include: BORDER });
results.inspectWrongSelector = await call('inspect', { url: base + '/target.html', region: '.carousel-pause', widths });
results.inspectHiddenAncestor = await call('inspect', { url: base + '/target.html', region: '.hero .pause', widths, include: ['visible','display','width','height'] });
results.inspectMultiMatch = await call('inspect', { url: base + '/target.html', region: '.category-card', widths: [1280] });
results.compareFresh = await call('compare', { referenceUrl: base + '/reference.html', targetUrl: base + '/target.html', region: '.category-grid', widths });
const handle = results.compareFresh.body?.handle ?? results.compareFresh.body?.referenceHandle;
results.compareCachedDetail = handle ? await call('compare', { referenceHandle: handle, targetUrl: base + '/target.html',
  detail: { element: 'region', property: 'border-top-width', sample: '1280' } }) : { skipped: 'no handle in fresh compare' };

await client.close(); site.close(); cors.close(); closed.close();
// Sanitize: replace loopback ports so evidence is stable.
const json = JSON.stringify({ build, tools, at: new Date().toISOString(), results }, null, 2)
  .replace(/(127\.0\.0\.1|localhost):\d+/g, '$1:PORT');
writeFileSync(out, json);
console.log(out, createHash('sha256').update(json).digest('hex').slice(0, 16));
