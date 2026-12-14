import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { test, type TestContext } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { chromium } from 'playwright-core';
import { createInspectionServer } from './mcp-server.ts';
import { withInspection } from './trial.ts';

const launch = chromium.launchPersistentContext.bind(chromium);

function observeLaunches(t: TestContext, missing = false) {
  const attempts: {profile: string; channel?: string; sandbox?: boolean}[] = [];
  const observe: typeof launch = async (profile, options) => {
    attempts.push({profile, channel:options?.channel, sandbox:options?.chromiumSandbox});
    if (missing) throw new Error('private installation path');
    return launch(profile, options);
  };
  t.mock.method(chromium, 'launchPersistentContext', observe);
  return attempts;
}

test('[PBT-19] inspects multiple widths without reloads and closes only its own temporary browser', async t => {
  const attempts = observeLaunches(t);
  const owned = await withInspection(async (trial, reference, target) => {
    const {profile, channel} = attempts.at(-1)!;
    assert(channel === 'chrome' || channel === 'msedge');
    assert(existsSync(profile));
    const browser = reference.context().browser()!;
    const other = await launch('', {channel});
    t.after(() => other.close());
    const peer = await other.newPage();
    const viewport = {width:777, height:555};
    await peer.setViewportSize(viewport);
    await peer.setContent('<main>Independent</main>');
    const checkPeer = async () => {
      assert(other.browser()?.isConnected());
      assert.deepEqual(peer.viewportSize(), viewport);
      assert.equal(await peer.getByRole('main').textContent(), 'Independent');
    };
    const html = '<main><h1>Sample</h1></main>';
    await reference.setContent(html);
    await target.setContent(html + '<style>@media(max-width:400px){h1{font-size:19px}}</style>');
    const widths = [390,768,1440];
    const version = {revision:'1', environment:'local'};
    const report = await trial.compare({page:reference,...version}, {page:target,...version}, {region:'main',widths});
    assert.deepEqual(report.widths, {reference:widths, target:widths});
    assert.deepEqual(report.loads, {reference:0, target:0});
    assert.match(report.lines.join(' '), /font-size .*19px .*390/);
    await checkPeer();
    return {browser, checkPeer};
  });
  assert(!owned.browser.isConnected());
  for (const {profile} of attempts) assert(!existsSync(profile));
  await owned.checkPeer();
});

test('[PBT-19] closes the browser and removes its profile when the task fails', async t => {
  const attempts = observeLaunches(t);
  let closed = false;
  await assert.rejects(withInspection(async (_trial, reference) => {
    reference.on('close', () => { closed = true; });
    throw new Error('fixture failure');
  }), /fixture failure/);
  assert(closed);
  for (const {profile} of attempts) assert(!existsSync(profile));
});

test('[PBT-19] tries Chrome then Edge and removes both failed profiles with a clear error', async t => {
  const attempts = observeLaunches(t, true);
  await assert.rejects(withInspection(async () => assert.fail()), {
    message:/^Cannot launch Google Chrome or Microsoft Edge\. Check that either browser is installed and can run locally\.$/,
  });
  assert.deepEqual(attempts.map(a => a.channel), ['chrome','msedge']);
  assert.notEqual(attempts[0].profile, attempts[1].profile);
  for (const {profile} of attempts) assert(!existsSync(profile));
});

test('[PCEQ-60] inspector launches use a temporary profile and keychain-free flags', async t => {
  const seen: {profile: string; options?: Parameters<typeof launch>[1]}[] = [];
  t.mock.method(chromium, 'launchPersistentContext', async (profile: string, options?: Parameters<typeof launch>[1]) => {
    seen.push({profile, options});
    throw new Error('not launched');
  });
  await assert.rejects(withInspection(async () => assert.fail()));
  assert.equal(seen.length, 2);
  for (const {profile, options} of seen) {
    assert.match(profile, /aimee-inspection-/);
    assert.equal(options?.ignoreDefaultArgs, undefined);
  }
  t.mock.restoreAll();
  // Bundled Chromium with the same arguments shows the effective command line.
  const {channel: _channel, ...options} = seen[0].options!;
  const server = await chromium.launchServer({args:options.args, ignoreDefaultArgs:options.ignoreDefaultArgs, headless:true});
  t.after(() => server.close());
  const argv = server.process().spawnargs;
  assert(argv.includes('--use-mock-keychain'));
  assert(argv.includes('--password-store=basic'));
});

test('[PBT-20] reuses a reference across MCP calls, returns style evidence and defers gated pages', async t => {
  const profiles = observeLaunches(t);
  const links = Array.from({length:26}, (_, index) => `<a href="/link-${index}">Link ${index}</a>`).join('');
  let referenceRequests = 0;
  let mutations = 0;
  let otherPortReads = 0;
  const other = createServer((_req, res) => {
    otherPortReads++;
    res.end('');
  }).listen(0, '127.0.0.1');
  await once(other, 'listening');
  t.after(() => other.close());
  const otherAddress = other.address();
  assert(otherAddress && typeof otherAddress === 'object');
  const site = createServer((req, res) => {
    if (req.url === '/access') {
      res.writeHead(302, {location:'/sign-in?state=withheld-sign-in-data'}).end();
      return;
    }
    if (req.url === '/mutation') {
      mutations++;
      res.writeHead(204).end();
      return;
    }
    if (req.url === '/reference') referenceRequests++;
    const size = req.url === '/target' ? 36 : 24;
    res.writeHead(200, {'content-type':'text/html'});
    res.end(req.url?.startsWith('/sign-in')
      ? '<main><h1>Sign in to continue</h1><form><input type="password"></form></main>'
      : `<script src="http://127.0.0.1:${otherAddress.port}/other.js"></script>
         <main>${links}<h1 style="font-size:${size}px">Test heading</h1></main>
         <script>
           fetch('/mutation', {method:'POST', body:'test'}).catch(() => {});
           addEventListener('resize', () => history.replaceState(null, '', '#' + innerWidth));
         </script>`);
  }).listen(0, '127.0.0.1');
  await once(site, 'listening');
  t.after(() => site.close());
  const address = site.address();
  assert(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createInspectionServer();
  const client = new Client({name:'inspection-test', version:'1.0.0'});
  t.after(async () => { await client.close(); await server.close(); });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  assert.deepEqual((await client.listTools()).tools.map(tool => tool.name).sort(), ['compare', 'inspect', 'storefront_access']);

  const widths = [390,1100,1440,1920];
  const inspection = CallToolResultSchema.parse(await client.callTool({name:'inspect', arguments:{
    url:base + '/reference', region:'main', widths, element:27, include:['font-size'],
  }}));
  const handle = inspection.structuredContent?.handle;
  assert.equal(inspection.isError, false);
  assert.equal(typeof handle, 'string');
  assert.deepEqual(inspection.structuredContent?.samples, Object.fromEntries(widths.map(width => [width, {
    width, role:'heading', values:{'font-size':'24px'},
    styles:{'font-size':{origin:'style_field', computed:'24px',
      declaration:{property:'font-size', value:'24px', selector:'inline', layer:null, important:false},
      blocks:0, section:false, entry:false, unreadable:0, unsupported:false, evidence:'declaration'}},
    missing:['Blocks snapshot truncated'], truncated:false, complete:true,
  }])));
  assert.equal(inspection.structuredContent?.incomplete, false);
  assert.equal(referenceRequests, 1);
  assert.equal(profiles.length, 1);
  assert.equal(profiles[0].sandbox, true);
  assert(!existsSync(profiles[0].profile));

  const gated = CallToolResultSchema.parse(await client.callTool({
    name:'compare', arguments:{referenceHandle:handle, targetUrl:base + '/access'},
  }));
  assert.equal(gated.isError, true);
  assert.deepEqual(gated.structuredContent, {
    status:'access-required', side:'target', site:base, message:'Open this page in your existing browser for inspection.',
  });
  assert.doesNotMatch(JSON.stringify(gated), /withheld-sign-in-data/);

  const comparison = CallToolResultSchema.parse(await client.callTool({name:'compare', arguments:{
    referenceHandle:handle, targetUrl:base + '/target',
    detail:{element:'heading27', property:'font-size', sample:'390'},
  }}));
  assert.equal(comparison.isError, false);
  assert.equal(comparison.structuredContent?.handle, handle);
  assert.equal(comparison.structuredContent?.referenceReads, 0);
  assert.deepEqual(comparison.structuredContent?.widths, {reference:widths, target:widths});
  assert.deepEqual(comparison.structuredContent?.loads, {reference:0, target:1});
  assert.match(JSON.stringify(comparison.structuredContent?.lines), /heading27 font-size 24px -> 36px style_field/);
  assert.deepEqual(comparison.structuredContent?.detail, {
    element:'heading27', property:'font-size', from:'24px', to:'36px', status:'different',
    owner:{origin:'style_field', computed:'36px',
      declaration:{property:'font-size', value:'36px', selector:'inline', layer:null, important:false},
      blocks:0, section:false, entry:false, unreadable:0, unsupported:false, evidence:'declaration'},
  });
  assert.equal(referenceRequests, 1);
  const freshComparison = CallToolResultSchema.parse(await client.callTool({name:'compare', arguments:{
    referenceUrl:base + '/reference', targetUrl:base + '/target', region:'main', widths:[390],
  }}));
  assert.equal(freshComparison.isError, false);
  assert.notEqual(freshComparison.structuredContent?.handle, handle);
  assert.equal(freshComparison.structuredContent?.referenceReads, 1);
  assert.deepEqual(freshComparison.structuredContent?.loads, {reference:1, target:1});
  assert.equal(referenceRequests, 2);
  assert.equal(mutations, 0);
  assert.equal(otherPortReads, 0);
  for (const {profile} of profiles) assert(!existsSync(profile));
});

async function fixtureClient(t: TestContext, html: (path: string) => string | number) {
  observeLaunches(t);
  const site = createServer((req,res) => {
    const body = html(req.url!);
    if (typeof body === 'number') return res.writeHead(body).end();
    res.writeHead(200,{'content-type':'text/html'}).end(body);
  }).listen(0,'127.0.0.1');
  await once(site,'listening');
  t.after(() => site.close());
  const address = site.address();
  assert(address && typeof address === 'object');
  const base = 'http://127.0.0.1:' + address.port;
  const [clientTransport,serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createInspectionServer();
  const client = new Client({name:'comparison-test',version:'1.0.0'});
  t.after(async () => { await client.close(); await server.close(); });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  const compare = async (args: Record<string,unknown>) => {
    const result = CallToolResultSchema.parse(await client.callTool({name:'compare', arguments:args}));
    assert.equal(result.isError,false);
    return result.structuredContent!;
  };
  return {base,compare,client};
}

test('[PBT-48] distinguishes invalid, absent and ambiguous selectors, HTTP errors and load failures', async t => {
  // Chromium aborts a document navigation on 204 (no page to commit).
  const {base,client} = await fixtureClient(t, path => path === '/private-404' ? 404 : path === '/private-load'
    ? 204 : '<main><p>Private text</p><p></p><p></p></main>');
  for (const [path,region,code,message] of [
    ['/private-page','#private-id > > p','invalid-selector',/invalid CSS selector/i],
    ['/private-page','#private-id','no-match',/matched no elements/],
    ['/private-page','p','multiple-matches',/matched 3 elements/],
    ['/private-404','main','http-error',/HTTP 404/],
    ['/private-load','main','page-load-failed',/could not load/],
  ] as const) {
    const result = CallToolResultSchema.parse(await client.callTool({name:'inspect',
      arguments:{url:base + path, region, widths:[1280]}}));
    assert(result.isError);
    assert.equal(result.structuredContent?.code, code);
    assert.match(String(result.structuredContent?.message), message);
    assert.doesNotMatch(JSON.stringify(result), /private|net::|page\.goto/i);
  }
  const result = CallToolResultSchema.parse(await client.callTool({name:'compare', arguments:{
    referenceUrl:base, targetUrl:base, region:'main', targetRegion:'p', widths:[1280],
  }}));
  assert.equal(result.structuredContent?.side, 'target');
  assert.equal(result.structuredContent?.code, 'multiple-matches');
});

test('[PBT-24] returns safe custom properties and max-width and explains missing includes', async t => {
  const {base,client} = await fixtureClient(t, () =>
    '<style>:root{--aimee-max-width: 72rem; --Private: url(/private-data); --Label: secret}</style>' +
    '<main style="max-width:var(--aimee-max-width)"></main>');
  const result = CallToolResultSchema.parse(await client.callTool({name:'inspect', arguments:{
    url:base, region:'main', widths:[1280], include:['--aimee-max-width','max-width','--Private','--Label','--absent','not-measured'],
  }}));
  assert.equal(result.isError,false);
  const {samples} = result.structuredContent!;
  assert.partialDeepStrictEqual(samples, {'1280':{
    values:{'--aimee-max-width':'72rem', 'max-width':'1152px','--Private':'withheld','--Label':'withheld'},
    missing:['--absent: custom property has no computed value','not-measured: measurement unavailable or unsupported'],
  }});
  assert.doesNotMatch(JSON.stringify(result), /private-data|secret/);
});

test('[PBT-24] withholds physical size winners when logical constraints compete on either axis', async t => {
  const {base,client} = await fixtureClient(t, () => `<style>
    body {container-type:inline-size}
    @layer aimee-store {main {max-width:500px;min-height:20px;min-width:40px}}
    @container (width > 600px) {main {max-inline-size:300px}}
    main {min-block-size:60px}
    @media (width < 500px) {main {writing-mode:vertical-rl;max-block-size:250px}}
  </style><main></main>`);
  const result = CallToolResultSchema.parse(await client.callTool({name:'inspect', arguments:{
    url:base, region:'main', widths:[390,1280], include:['max-width','min-height','min-width'],
  }}));
  assert.equal(result.isError,false);
  const {samples} = result.structuredContent!;
  assert.partialDeepStrictEqual(samples, {
    '1280':{styles:{
      'max-width':{computed:'300px',origin:'unknown',unsupported:true},
      'min-height':{computed:'60px',origin:'unknown',unsupported:true},
      'min-width':{computed:'40px',origin:'store_stylesheet',unsupported:false},
    }},
    '390':{styles:{'max-width':{computed:'250px',origin:'unknown',unsupported:true}}},
  });
  assert.doesNotMatch(JSON.stringify(samples), /500px/);
});

test('[PBT-23] reaches late subregions at mobile and desktop and identifies uncovered nodes',async t => {
  const links = Array.from({length:200},(_,i) => '<a>Link ' + i + '</a>').join(' ');
  const {base,compare} = await fixtureClient(t,path =>
    '<main><nav>' + links + '</nav><section><a>Last</a></section></main>' +
    (path === '/target' ? '<style>section a{font-size:23px}</style>' : ''));
  const report = await compare({referenceUrl:base + '/reference', targetUrl:base + '/target',
    region:'main',widths:[390,1440],detail:{element:'link201',property:'font-size',sample:'1440'}});
  const lines = JSON.stringify(report.lines);
  assert.match(lines,/link201 font-size .*23px .*@all/);
  assert.match(lines,/subregions/);
  assert.match(lines,/reference 29 skipped \(#172-200\)/);
  assert.match(lines,/target 29 skipped \(#172-200\)/);
  assert.equal(report.incomplete,true);
  assert.match(JSON.stringify(report.detail),/"to":"23px"/);
  assert(lines.length <= 1250);
});

test('[PBT-25] reuses target detail and refreshes for URL, selector, draft, page state and widths',async t => {
  let reads = 0;
  let size = 20;
  const {base,compare} = await fixtureClient(t,path => {
    if (path.startsWith('/target')) reads++;
    const px = path === '/reference' ? 16 : size;
    return '<main><h1 style="font-size:' + px + 'px">Title</h1></main>';
  });
  const pages = {referenceUrl:base + '/reference', targetUrl:base + '/target',region:'main'};
  const first = await compare({...pages,widths:[390,1440]});
  const args = {referenceHandle:first.handle,targetUrl:pages.targetUrl};
  const detail = {element:'heading1',property:'font-size',sample:'390'};
  const follow = await compare({...args,detail});
  assert.deepEqual(follow.loads,{reference:0,target:0});
  assert.deepEqual(follow.lines,first.lines);
  assert.match(JSON.stringify(follow.detail),/"to":"20px".*"origin":"style_field"/);
  assert.equal(reads,1);
  const updates: Record<string,string> = {};
  for (const change of [{targetUrl:pages.targetUrl + '?v=2'}, {targetRegion:'body main'},
    {draftRevision:'next-draft'}, {pageState:'updated-theme'}]) {
    Object.assign(updates,change);
    size++;
    const query = {...args,...updates,detail};
    const fresh = await compare(query);
    assert.deepEqual(fresh.loads,{reference:0,target:1});
    assert.match(JSON.stringify(fresh.detail),new RegExp('"to":"' + size + 'px"'));
    const again = await compare({...query,detail:{...detail,sample:'1440'}});
    assert.deepEqual(again.loads,{reference:0,target:0});
    assert.deepEqual(again.detail,fresh.detail);
  }
  assert.equal(reads,5);
  const refresh = await compare({...args,...updates});
  assert.deepEqual(refresh.loads,{reference:0,target:1});
  const resized = await compare({...pages,...updates,widths:[390],detail});
  assert.deepEqual(resized.loads,{reference:1,target:1});
  assert.deepEqual(resized.samples,['390']);
  assert.notEqual(resized.handle,first.handle);
  assert.equal(reads,7);
});

test('[PBT-31] retrieves the parent rule from the saved comparison without reading either page',async t => {
  let reads = 0;
  const {base,compare} = await fixtureClient(t,path => {
    reads++;
    return '<main><div><p style="margin:0">Private</p></div></main>' +
      (path === '/target' ? '<style>div{padding-top:14px}</style>' : '');
  });
  const targetUrl = base + '/target';
  const first = await compare({referenceUrl:base + '/reference',targetUrl,region:'main',widths:[390,1440]});
  for (const sample of ['390','1440']) {
    const follow = await compare({referenceHandle:first.handle,targetUrl,detail:{element:'paragraph2',property:'y',sample}});
    assert.deepEqual(follow.loads,{reference:0,target:0});
    assert.equal(follow.referenceReads,0);
    assert.match(JSON.stringify(follow.detail),/"property":"padding-top".*"selector":"div"/);
    assert.doesNotMatch(JSON.stringify(follow),/Private/);
  }
  assert.equal(reads,2);
});

test('[PBT-34] omitted target selector reuses both captures until the comparison changes', async t => {
  const reads: string[] = [];
  const {base,compare} = await fixtureClient(t, path => {
    if (path === '/reference' || path === '/target') reads.push(path);
    return path === '/reference' ? '<main id="original">Title</main>' :
      '<main id="preview" style="padding:20px">Title</main><aside style="padding:10px">Title</aside>';
  });
  const targetUrl = base + '/target';
  const first = await compare({referenceUrl:base + '/reference', region:'#original',
    targetUrl, targetRegion:'#preview', widths:[390,1100,1440,1920]});
  const args = {referenceHandle:first.handle, targetUrl};
  const detail = {element:'region0', property:'padding-left', sample:'1440'};
  const cached = await compare({...args,detail});
  assert.deepEqual(cached.loads,{reference:0,target:0});
  assert.equal(cached.referenceReads,0);
  assert.deepEqual(cached.lines,first.lines);
  assert.equal((cached.detail as {to:string}).to,'20px');
  assert.deepEqual(reads,['/reference','/target']);
  const changed = await compare({...args,detail,targetRegion:'aside'});
  assert.deepEqual(changed.loads,{reference:0,target:1});
  assert.equal((changed.detail as {to:string}).to,'10px');
  const again = await compare({...args,detail});
  assert.deepEqual(again.detail,changed.detail);
  assert.deepEqual(again.loads,{reference:0,target:0});
  assert.equal(again.referenceReads,0);
  assert.deepEqual(reads,['/reference','/target','/target']);
});

test('[PBT-35] matches the content-box positioning area and keeps the 1100px button wrap', async t => {
  const reference = readFileSync(new URL('./fixtures/reference.html',import.meta.url),'utf8');
  const target = readFileSync(new URL('./fixtures/target.html',import.meta.url),'utf8');
  const {base,compare} = await fixtureClient(t, path => path === '/reference' ? reference :
    path === '/narrow' ? target + '<style>img { width:1200px }</style>' : target);
  const targetUrl = base + '/target';
  const first = await compare({referenceUrl:base + '/reference',region:'#hero',targetUrl,targetRegion:'#inset',
    widths:[390,1100,1440,1920]});
  const lines = first.lines as string[];
  assert(lines.includes('region0 content-box and target-image2 same positioning area, cover at 50% 50% @all'));
  assert(lines.includes('button1 wrapped false -> true @1100'));
  assert.doesNotMatch(lines.join(' '),/target-image2 extra|data:image|svg\+xml/);
  const read = async (element: string, property: string, sample = '1440') => {
    const result = await compare({referenceHandle:first.handle,targetUrl,detail:{element,property,sample}});
    assert.deepEqual(result.loads,{reference:0,target:0});
    assert.equal(result.referenceReads,0);
    return result.detail as {from?:unknown;to?:unknown};
  };
  for (const [key,expected] of Object.entries({width:1280,height:620,x:80,y:40,position:'50% 50%'})) {
    assert.equal((await read('region0','background-' + key)).from,expected);
    assert.equal((await read('target-image2','object-' + key)).to,expected);
  }
  assert.equal((await read('region0','background-origin')).from,'content-box');
  assert.equal((await read('region0','background-size')).from,'cover');
  assert.equal((await read('target-image2','object-fit')).to,'cover');
  for (const width of ['390','1100','1440','1920']) {
    assert.equal((await read('button1','wrapped',width)).to,width === '1100');
  }
  const narrow = await compare({referenceHandle:first.handle,targetUrl:base + '/narrow',targetRegion:'#inset',
    detail:{element:'target-image2',property:'object-width',sample:'1440'}});
  assert.doesNotMatch(JSON.stringify(narrow.lines),/same positioning area/);
  assert.equal((narrow.detail as {to:number}).to,1200);
});

test('[PBT-41] closed sign-in dialogs leave the public header measurable without login evidence', async t => {
  const {base, compare} = await fixtureClient(t, path => {
    const hidden = '<dialog><form><label>Private name<input type="password"></label><button>Private</button></form></dialog>';
    const size = path === '/public' ? 18 : 24;
    return '<header>' + hidden + '<a style="font-size:' + size + 'px">Shop</a></header>';
  });
  const report = await compare({referenceUrl:base + '/public', targetUrl:base + '/target',
    region:'header', widths:[390], detail:{element:'link2',property:'font-size',sample:'390'}});
  assert.equal((report.detail as {to:string}).to, '24px');
  assert.doesNotMatch(JSON.stringify(report), /Private|button1|password/);
});

test('[PBT-41] rejects secret query and fragment keys before launch without echoing values', async t => {
  const attempts = observeLaunches(t, true);
  const [a,b] = InMemoryTransport.createLinkedPair();
  const server = createInspectionServer();
  const client = new Client({name:'url-test',version:'1.0.0'});
  t.after(async () => { await client.close(); await server.close(); });
  await server.connect(b);
  await client.connect(a);
  for (const suffix of ['?signature=fixture-only-marker','#access_token=fixture-only-marker']) {
    const result = await client.callTool({name:'inspect', arguments:{
      url:'https://127.0.0.1/store' + suffix, region:'main',
    }});
    assert.equal(result.isError, true);
    assert.doesNotMatch(JSON.stringify(result), /fixture-only-marker/);
  }
  assert.equal(attempts.length, 0);
});

test('[PBT-44] protected preview URLs stay out of inspect and both compare inputs', async t => {
  const attempts = observeLaunches(t, true);
  const [a,b] = InMemoryTransport.createLinkedPair();
  const server = createInspectionServer();
  const client = new Client({name:'preview-test',version:'1.0.0'});
  t.after(async () => { await client.close(); await server.close(); });
  await server.connect(b);
  await client.connect(a);
  const page = 'https://example.com/';
  for (const key of ['?preview=', '?x=1&PREVIEW=', '#/draft?pr%65view=']) {
    const preview = page + key + 'fixture-only-marker';
    for (const args of [{url:preview}, {referenceUrl:preview,targetUrl:page}, {referenceUrl:page,targetUrl:preview}]) {
      const result = await client.callTool({name:'url' in args ? 'inspect' : 'compare', arguments:{...args,region:'main'}});
      assert.equal(result.isError, true);
      assert.match(JSON.stringify(result), /protected previews.*existing browser/);
      assert.doesNotMatch(JSON.stringify(result), /fixture-only-marker/);
    }
  }
  assert.equal(attempts.length, 0);
});

async function inspectWith(client: Client, args: Record<string,unknown>) {
  const result = CallToolResultSchema.parse(await client.callTool({name:'inspect', arguments:args}));
  assert.equal(result.isError,false);
  return result.structuredContent as {incomplete:boolean; samples:Record<string,{
    values:Record<string,unknown>; styles:Record<string,Record<string,unknown>>; missing:string[];
    complete:boolean; unchecked?:Record<string,string>;
  }>};
}

test('[PCEQ-60] inspect measures four border sides and corners with shorthand winners per width and default sources', async t => {
  const {base,client} = await fixtureClient(t, () => `<style>
    main {border:1px solid rgb(10, 20, 30);border-radius:4px}
    @media (min-width:800px) {main {border-top-width:3px;border-top-left-radius:12px}}
  </style><main><p>Text</p></main>`);
  const region = await inspectWith(client, {url:base, region:'main', widths:[390,1280], include:['border','border-radius']});
  assert.equal(region.incomplete,false);
  for (const [width,top,corner] of [['390','1px','4px'],['1280','3px','12px']]) {
    const sample = region.samples[width];
    assert.equal(sample.complete,true);
    assert.equal(sample.unchecked,undefined);
    assert.equal(Object.keys(sample.values).length,16);
    assert.partialDeepStrictEqual(sample.values, {
      'border-top-width':top, 'border-right-width':'1px', 'border-bottom-width':'1px', 'border-left-width':'1px',
      'border-top-style':'solid', 'border-left-style':'solid', 'border-bottom-color':'rgb(10, 20, 30)',
      'border-top-left-radius':corner, 'border-top-right-radius':'4px', 'border-bottom-right-radius':'4px',
      'border-bottom-left-radius':'4px',
    });
    assert.partialDeepStrictEqual(sample.styles['border-top-width'], {computed:top, evidence:'declaration',
      declaration:{property:'border-top-width', value:top, selector:'main'}});
    assert.partialDeepStrictEqual(sample.styles['border-left-style'], {evidence:'declaration',
      declaration:{property:'border-left-style', value:'solid', selector:'main'}});
  }
  const child = await inspectWith(client, {url:base, region:'main', widths:[390], element:1, include:['border-top-style','border-top-width']});
  assert.deepEqual(child.samples['390'].values, {'border-top-style':'none','border-top-width':'0px'});
  const owner = child.samples['390'].styles['border-top-style'];
  assert.equal(owner.evidence,'default');
  assert.equal(owner.origin,'unknown');
  assert.equal(owner.declaration,undefined);
});

test('[PCEQ-60] a border hidden by an ancestor at one width is unchecked there and measured at the other', async t => {
  const {base,client} = await fixtureClient(t, () => `<style>
    p {border:2px solid red}
    @media (max-width:500px) {div {display:none}}
  </style><main><div><p>Text</p></div></main>`);
  const result = await inspectWith(client, {url:base, region:'main', widths:[390,1280], element:2, include:['border-width','color']});
  assert.equal(result.incomplete,true);
  const narrow = result.samples['390'];
  assert.equal(narrow.complete,false);
  assert.deepEqual(Object.keys(narrow.values),['color']);
  assert.deepEqual(narrow.unchecked, Object.fromEntries(['top','right','bottom','left'].map(side =>
    ['border-' + side + '-width','element-hidden'])));
  assert(narrow.missing.includes('border-top-width: element hidden at this width'));
  assert.equal(narrow.styles['border-top-width'],undefined);
  const wide = result.samples['1280'];
  assert.equal(wide.complete,true);
  assert.partialDeepStrictEqual(wide.values, {'border-top-width':'2px','border-left-width':'2px'});
});

test('[PCEQ-61] separates proven border winners from logical and var() shorthand evidence', async t => {
  const {base,client} = await fixtureClient(t, () => `<style>
    main {border-left:1px solid; --edge:4px dashed; border-bottom:var(--edge); border-top:2px solid}
    main {border-inline-start-width:5px}
  </style><main></main>`);
  const {samples} = await inspectWith(client, {url:base, region:'main', widths:[1280],
    include:['border-left-width','border-bottom-width','border-top-width']});
  const {values,styles} = samples['1280'];
  assert.deepEqual(values, {'border-left-width':'5px','border-bottom-width':'4px','border-top-width':'2px'});
  assert.partialDeepStrictEqual(styles['border-left-width'], {computed:'5px', evidence:'uncertain', reason:'logical-property', unsupported:true});
  assert.equal(styles['border-left-width'].declaration,undefined);
  assert.partialDeepStrictEqual(styles['border-bottom-width'], {computed:'4px', evidence:'uncertain', reason:'shorthand-variable'});
  assert.partialDeepStrictEqual(styles['border-top-width'], {evidence:'declaration', declaration:{value:'2px'}});
  assert.equal(styles['border-top-width'].reason,undefined);
});

test('[PCEQ-61] a missing element, selector or hidden side never reports a border match', async t => {
  const {base,client,compare} = await fixtureClient(t, () => `<style>
    p {border:1px solid red}
    @media (max-width:500px) {p {display:none}}
  </style><main><p>Text</p></main>`);
  const absent = await inspectWith(client, {url:base, region:'main', widths:[390], element:99, include:['border-top-width']});
  assert.equal(absent.incomplete,true);
  assert.deepEqual(absent.samples['390'].values,{});
  assert.deepEqual(absent.samples['390'].unchecked,{'border-top-width':'element-unavailable'});
  const noMatch = CallToolResultSchema.parse(await client.callTool({name:'compare', arguments:{
    referenceUrl:base, targetUrl:base, region:'main', targetRegion:'#absent', widths:[390],
  }}));
  assert.equal(noMatch.isError,true);
  assert.equal(noMatch.structuredContent?.code,'no-match');
  assert.equal(noMatch.structuredContent?.lines,undefined);
  const first = await compare({referenceUrl:base + '/reference', targetUrl:base + '/target', region:'main', widths:[390,1280]});
  const read = (element: string, property: string, sample: string) =>
    compare({referenceHandle:first.handle, targetUrl:base + '/target', detail:{element, property, sample}});
  const hidden = await read('paragraph1','border-top-width','390');
  assert.partialDeepStrictEqual(hidden.detail, {status:'unchecked', reason:'element-hidden'});
  const shown = await read('paragraph1','border-width','1280');
  assert.partialDeepStrictEqual(shown.detail, {status:'match', longhands:{'border-top-width':{from:'1px', to:'1px', status:'match'}}});
  const missing = await read('heading42','border-top-width','1280');
  assert.equal(missing.detail,null);
  assert.equal(missing.detailReason,'element-unavailable');
});

test('[PCEQ-60] compare reports border changes once per shorthand and a cached detail returns border fields', async t => {
  let reads = 0;
  const {base,compare} = await fixtureClient(t, path => {
    if (path === '/target') reads++;
    return path === '/target'
      ? '<style>main{border:2px dashed rgb(0, 0, 0);border-radius:8px;color:red}</style><main><p>Text</p></main>'
      : '<style>main{border:1px solid rgb(0, 0, 0);border-radius:2px}</style><main><p>Text</p></main>';
  });
  const targetUrl = base + '/target';
  const first = await compare({referenceUrl:base + '/reference', targetUrl, region:'main', widths:[390,1440]});
  const lines = JSON.stringify(first.lines);
  assert.match(lines,/region0 border-width 1px -> 2px storefront_unlayered @all/);
  assert.match(lines,/region0 border-style solid -> dashed/);
  assert.match(lines,/region0 border-radius 2px -> 8px/);
  assert.doesNotMatch(lines,/border-top-|border-color|border-\w+-color/);
  const cached = await compare({referenceHandle:first.handle, targetUrl,
    detail:{element:'region0', property:'border-top-width', sample:'390'}});
  assert.deepEqual(cached.loads,{reference:0,target:0});
  assert.equal(cached.referenceReads,0);
  assert.partialDeepStrictEqual(cached.detail, {element:'region0', property:'border-top-width', from:'1px', to:'2px',
    status:'different', owner:{computed:'2px', evidence:'declaration',
      declaration:{property:'border-top-width', value:'2px', selector:'main'}}});
  const radius = await compare({referenceHandle:first.handle, targetUrl,
    detail:{element:'region0', property:'border-radius', sample:'1440'}});
  assert.deepEqual(radius.loads,{reference:0,target:0});
  const corners = (radius.detail as {status:string; longhands:Record<string,{to:string}>});
  assert.equal(corners.status,'different');
  assert.deepEqual(Object.values(corners.longhands).map(corner => corner.to),['8px','8px','8px','8px']);
  const color = await compare({referenceHandle:first.handle, targetUrl,
    detail:{element:'region0', property:'border-top-color', sample:'390'}});
  assert.partialDeepStrictEqual(color.detail, {status:'match', from:'rgb(0, 0, 0)', to:'rgb(0, 0, 0)'});
  assert.equal(reads,1);
});
