import assert from 'node:assert/strict';
import dns from 'node:dns/promises';
import { EventEmitter } from 'node:events';
import https, { type RequestOptions } from 'node:https';
import { Readable } from 'node:stream';
import { test, type TestContext } from 'node:test';
import { chromium } from 'playwright-core';
import { explain, type Owner } from './measure.ts';
import { readPage } from './read-page.ts';
import { InputError, publicStylesheet } from './site-egress.ts';

const address = '93.184.216.34';
function transport(t: TestContext, css: Record<string,string>) {
  const requests: RequestOptions[] = [];
  t.mock.method(dns, 'lookup', async () => [{address, family:4}]);
  t.mock.method(https, 'get', (options: RequestOptions, respond: (response: Readable) => void) => {
    requests.push(options);
    const body = css['https://' + options.servername + options.path];
    respond(Object.assign(Readable.from([Buffer.from(body ?? '')]), {
      statusCode:body === undefined ? 404 : 200, headers:{'content-type':'text/css; charset=utf-8'},
    }));
    return new EventEmitter();
  });
  return requests;
}

async function capture(t: TestContext, html: string, css: Record<string,string>, signed = true,
  properties = ['color','font-weight','width']) {
  const browser = await chromium.launch({channel:'chrome'}).catch(() => chromium.launch({channel:'msedge'}));
  t.after(() => browser.close());
  const page = await browser.newPage();
  const url = 'https://shop.example.org/private';
  const requests = transport(t, css);
  const browserRequests: string[] = [];
  await page.route('**/*', async route => {
    const href = route.request().url();
    if (href === url) return route.fulfill({contentType:'text/html',body:html + '<main>Fixture</main>'});
    browserRequests.push(href);
    // A public page can reach DOMContentLoaded before its linked CSS arrives.
    if (!signed) await new Promise(resolve => setTimeout(resolve, 120));
    return route.fulfill({contentType:'text/css',body:css[href] ?? ''});
  });
  const samples: Record<string, Record<string, Owner>> = {};
  await readPage(page,'page',url,{region:'main',widths:[390,1280],signed},true,async ({key,probe}) => {
    samples[key] = await explain(probe!, 'main', 0, properties);
    assert(await page.evaluate(() => [...document.styleSheets].every(sheet => !Object.hasOwn(sheet,'cssRules'))));
  });
  return {samples, requests, browserRequests};
}

test('[PBT-24] a public font sheet and its import preserve the store winner across widths', async t => {
  const kit = 'https://fonts.example.org/kit.css?token=PRIVATE';
  const font = 'https://fonts.example.org/font.css';
  const {samples,requests,browserRequests} = await capture(t,
    '<style>@layer aimee-store {main{width:240px}}</style><link rel="stylesheet" href="' + kit + '">',
    {[kit]:'@import "./font.css";', [font]:'@font-face{font-family:Fixture;src:local(Fixture)}'});
  for (const sample of Object.values(samples)) {
    assert.equal(sample.width.origin,'store_stylesheet');
    assert.equal(sample.width.declaration?.value,'240px');
    assert.equal(sample.width.unreadable,0);
    assert(!sample.width.uncertain);
    assert(!sample.width.stylesheetHost);
  }
  assert.deepEqual(browserRequests,[kit,font]);
  assert.deepEqual(requests.map(r => r.path),['/kit.css?token=PRIVATE','/font.css']);
  for (const request of requests) {
    assert.equal(request.hostname,address);
    assert.equal(request.servername,'fonts.example.org');
    assert.deepEqual(request.headers,{host:'fonts.example.org','user-agent':'Mozilla/5.0',accept:'text/css'});
    assert.equal(request.agent,false);
  }
  assert.doesNotMatch(JSON.stringify(samples),/PRIVATE|kit\.css|font\.css/);
});

test('[PBT-24] the first unsigned width includes a linked stylesheet loaded during measurement', async t => {
  const url = 'https://cdn.example.org/delayed.css';
  const {samples,requests} = await capture(t,
    '<style>main{width:240px}</style><link rel="stylesheet" href="' + url + '">',
    {[url]:'main{width:150px}'}, false);
  const {width} = samples['390'];
  assert.equal(width.computed,'150px');
  assert.equal(width.declaration?.value,'150px');
  assert.equal(width.stylesheetHost,'cdn.example.org');
  assert.equal(width.unreadable,0);
  assert.equal(requests.length,1);
});

test('[PBT-24] public rules and imports participate in source order, media and specificity with host attribution', async t => {
  const sheet = 'https://assets.example.org/PRIVATE.css';
  const child = 'https://cdn.example.org/import.css';
  const {samples} = await capture(t,
    '<style>main{color:red;font-weight:300}</style><link rel="stylesheet" href="' + sheet + '">' +
    '<style>main{width:145px}</style>', {
      [sheet]:'@import "' + child + '"; main{color:blue;width:80px}',
      [child]:'@media(min-width:800px){body main{font-weight:700}}',
    });
  const wide = samples['1280'];
  assert.equal(wide.color.origin,'store_stylesheet');
  assert.equal(wide.color.stylesheetHost,'assets.example.org');
  assert.equal(wide.color.computed,'rgb(0, 0, 255)');
  assert.equal(wide.color.declaration?.value,'blue');
  assert.equal(wide['font-weight'].stylesheetHost,'cdn.example.org');
  assert.equal(wide['font-weight'].declaration?.selector,'body main');
  assert.equal(samples['390']['font-weight'].declaration?.value,'300');
  assert.equal(wide.width.declaration?.value,'145px');
  assert(!wide.width.stylesheetHost);
  assert.doesNotMatch(JSON.stringify(samples),/PRIVATE|import\.css/);
});

test('[PBT-24] failed and deeper imports stay unreadable by host with no recursive fetch', async t => {
  const sheet = 'https://assets.example.org/a.css';
  const child = 'https://cdn.example.org/import.css';
  const deep = 'https://nested.example.org/PRIVATE.css';
  const missing = 'https://missing.example.org/path.css';
  const css = {[sheet]:'@import "' + child + '"; @import "' + missing + '";', [child]:'@import "' + deep + '";'};
  const {samples,requests} = await capture(t, '<link rel="stylesheet" href="' + sheet + '">', css);
  assert.deepEqual(requests.map(r => r.path),['/a.css','/import.css','/path.css']);
  assert.deepEqual(samples['390'].width.unreadableHosts,['nested.example.org','missing.example.org']);
  assert(samples['390'].width.uncertain);
  assert.doesNotMatch(JSON.stringify(samples),/PRIVATE|path\.css/);
});

test('[PBT-24] refuses private, metadata and credentialed stylesheets before connecting', async t => {
  const get = t.mock.method(https,'get', () => { throw new Error('Unexpected connection'); });
  const lookup = t.mock.method(dns,'lookup', async () => [{address,family:4},{address:'10.0.0.4',family:4}]);
  for (const host of ['127.1','[::1]','[::ffff:192.168.1.1]','169.254.169.254','168.63.129.16','[fe80::1]',
    'metadata.google.internal','localhost','user:pass@cdn.example.org','cdn.example.org']) {
    await assert.rejects(publicStylesheet('https://' + host + '/style.css'),InputError);
  }
  await assert.rejects(publicStylesheet('http://cdn.example.org/style.css'),InputError);
  assert.equal(lookup.mock.callCount(),1);
  assert.equal(get.mock.callCount(),0);
});

test('[PBT-24] stops reading a stylesheet over one MiB', async t => {
  const url = 'https://cdn.example.org/large.css';
  transport(t, {[url]:' '.repeat(1024 * 1024 + 1)});
  await assert.rejects(publicStylesheet(url),/too large/);
});

const borders = ['border-top-width','border-top-style','border-top-color','border-left-width','border-top-left-radius'];

test('[PCEQ-60] a cross-origin linked stylesheet wins border longhands from its shorthand with host attribution', async t => {
  const sheet = 'https://cdn.example.org/PRIVATE-borders.css?token=PRIVATE';
  const {samples,requests} = await capture(t,
    '<style>main{border:1px solid red;border-radius:2px}</style><link rel="stylesheet" href="' + sheet + '">',
    {[sheet]:'main{border-top:4px dashed rgb(0, 0, 255)} @media(min-width:800px){main{border-radius:6px}}'}, true, borders);
  assert.equal(requests.length,1);
  for (const [width,radius] of [['390','2px'],['1280','6px']]) {
    const sample = samples[width];
    assert.deepEqual(sample['border-top-width'].declaration,
      {property:'border-top-width', value:'4px', selector:'main', layer:null, important:false});
    assert.equal(sample['border-top-width'].computed,'4px');
    assert.equal(sample['border-top-width'].stylesheetHost,'cdn.example.org');
    assert.equal(sample['border-top-width'].origin,'store_stylesheet');
    assert.equal(sample['border-top-width'].evidence,'declaration');
    assert.equal(sample['border-top-style'].declaration?.value,'dashed');
    assert.equal(sample['border-top-color'].computed,'rgb(0, 0, 255)');
    assert.equal(sample['border-top-color'].stylesheetHost,'cdn.example.org');
    // The page's own shorthand still owns the other sides.
    assert.equal(sample['border-left-width'].declaration?.value,'1px');
    assert(!sample['border-left-width'].stylesheetHost);
    assert.equal(sample['border-top-left-radius'].computed,radius);
    assert.equal(sample['border-top-left-radius'].stylesheetHost,width === '1280' ? 'cdn.example.org' : undefined);
    for (const owner of Object.values(sample)) {
      assert.equal(owner.unreadable,0);
      assert(!owner.uncertain);
    }
  }
  assert.doesNotMatch(JSON.stringify(samples),/PRIVATE|borders\.css/);
});

test('[PCEQ-61] an unreadable stylesheet leaves the readable border winner uncertain', async t => {
  const blocked = 'https://blocked.example.org/PRIVATE.css';
  const {samples} = await capture(t,
    '<style>main{border:2px solid red}</style><link rel="stylesheet" href="' + blocked + '">', {}, true, borders);
  for (const sample of Object.values(samples)) {
    const width = sample['border-top-width'];
    assert.equal(width.computed,'2px');
    assert.equal(width.declaration?.value,'2px');
    assert.equal(width.uncertain,true);
    assert.equal(width.evidence,'uncertain');
    assert.equal(width.reason,'unreadable-stylesheet');
    assert.deepEqual(width.unreadableHosts,['blocked.example.org']);
  }
  assert.doesNotMatch(JSON.stringify(samples),/PRIVATE/);
});
