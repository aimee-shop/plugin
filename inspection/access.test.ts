import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test, type TestContext } from 'node:test';
import { chromium, type LaunchOptions } from 'playwright-core';
import { AccessUnavailable, StorefrontAccess } from './access.ts';
import { PageReadError, readPage } from './read-page.ts';
import { InputError, publicAsset } from './site-egress.ts';

const url = 'https://127.0.0.1:4433/store';
const signal = new AbortController().signal;

test('[PBT-43] public asset reads cannot reuse private site access or URL credentials', async () => {
  for (const asset of ['https://127.0.0.1:4433/styles.css', 'https://[::1]/image.svg',
    'https://user:pass@example.com/font.ttf', 'http://example.com/image.jpg', 'https://admin.aimee.shop/style.css']) {
    await assert.rejects(publicAsset(asset, new URL(url).origin, signal), InputError);
  }
});

// Simulate the browser lifecycle without a desktop. The ZIP smoke test
// exercises the same transitions with a real browser and HTTPS form.
function fixture(t: TestContext, unavailable = false) {
  let closed = 0, invalidations = 0;
  const visited: string[] = [];
  const launches: string[] = [];
  const page = Object.assign(new EventEmitter(), {
    goto: async (value: string) => { visited.push(value); },
    viewportSize: () => ({width:390, height:800}),
    setViewportSize: async () => {},
    evaluate: async () => false,
    url: () => url, isClosed: () => false,
  });
  t.mock.method(chromium, 'launch', async (options: LaunchOptions) => {
    assert.equal(options.headless, false);
    assert.equal(options.chromiumSandbox, true);
    launches.push(options.channel!);
    if (unavailable) throw new Error('unavailable');
    return Object.assign(new EventEmitter(), {
      close: async () => { closed++; },
      newContext: async () => Object.assign(new EventEmitter(), {
        route: async () => {}, routeWebSocket: async () => {}, newPage: async () => page,
      }),
    });
  });
  const failedPages: string[] = [];
  const access = new StorefrontAccess(failed => {
    if (failed) failedPages.push(failed.url);
    else invalidations++;
  });
  t.after(() => access.shutdown());
  return {access, page, launches, visited, failedPages, closed:() => closed, invalidations:() => invalidations};
}

test('[PBT-41] a single HTTPS offer binds the visible window to the requested page', async t => {
  const {access, launches, visited} = fixture(t);
  assert.equal(access.offerFor('http://127.0.0.1/'), undefined);
  const offer = access.offerFor(url)!;
  assert(offer);
  assert.equal(access.offerFor(url), undefined);
  await assert.rejects(access.start('unapproved', signal), AccessUnavailable);
  assert.deepEqual(launches, []);
  const id = await access.start(offer, signal);
  assert.notEqual(id, offer);
  assert.deepEqual(launches, ['chrome']);
  assert.deepEqual(visited, [url]);
  await assert.rejects(access.start(offer, signal), AccessUnavailable);
});

test('[PBT-42] requires the original retry and invalidates evidence when access is lost', async t => {
  const {access, invalidations, closed} = fixture(t);
  const id = await access.start(access.offerFor(url)!, signal);
  assert.equal(invalidations(), 1);
  await assert.rejects(access.read('page', url + '/other', id, signal, async () => 1), AccessUnavailable);
  assert.equal(await access.read('page', url, id, signal, async () => 1), 1);
  assert.equal(await access.read('page', url + '/other', id, signal, async () => 2), 2);
  await assert.rejects(access.read('page', url, id, signal, async () => {
    throw new PageReadError('page', 'access-required');
  }), (error: PageReadError) => error.status === 'access-required' && !error.offer);
  assert.equal(invalidations(), 2);
  assert.equal(closed(), 1);
  assert.throws(() => access.check(id), AccessUnavailable);
});

test('[PBT-43] idle, window close and shutdown retire the task and release its browser', async t => {
  const {access, closed, page} = fixture(t);
  t.mock.timers.enable({apis:['setTimeout']});
  const first = await access.start(access.offerFor(url)!, signal);
  t.mock.timers.tick(599999);
  assert.equal(closed(), 0);
  t.mock.timers.tick(1);
  assert.equal(closed(), 1);
  assert.throws(() => access.check(first), AccessUnavailable);
  const second = await access.start(access.offerFor(url)!, signal);
  page.emit('close');
  assert.throws(() => access.check(second), AccessUnavailable);
  assert.equal(closed(), 2);
  const third = await access.start(access.offerFor(url)!, signal);
  await access.shutdown();
  assert.throws(() => access.check(third), AccessUnavailable);
  assert.equal(closed(), 3);
});

test('[PBT-43] timeouts and navigation failures keep the same login for the next page', async t => {
  const {access, page, failedPages, launches, closed} = fixture(t);
  const id = await access.start(access.offerFor(url)!, signal);
  page.goto = async value => {
    if (value !== 'about:blank') {
      const error = new Error('private navigation detail');
      if (value === url) error.name = 'TimeoutError';
      throw error;
    }
  };
  for (const path of [url, url + '/broken']) {
    await assert.rejects(access.read('target', path, id, signal, (p, signed) =>
      readPage(p, 'target', path, {region:'main', signed}, false, async () => assert.fail())),
    (error: PageReadError) => {
      assert.equal(error.status, 'page-error');
      assert.match(error.message, path === url ? /timed out/ : /Navigation/);
      assert.match(error.message, /existing signed-in browser/);
      assert.doesNotMatch(error.message, /private navigation detail/);
      assert(!error.offer);
      return true;
    });
  }
  assert.deepEqual(failedPages, [url, url + '/broken']);
  assert.equal(await access.read('page', url + '/normal', id, signal, async (_, signed) => signed), true);
  assert.equal(closed(), 0);
  assert.deepEqual(launches, ['chrome']);
});

test('[PBT-44] closing the window during a read leaves no usable access id or new offer', async t => {
  const {access, page, closed} = fixture(t);
  const id = await access.start(access.offerFor(url)!, signal);
  await assert.rejects(access.read('page', url, id, signal, async () => {
    page.emit('close');
    throw new Error('page closed');
  }), AccessUnavailable);
  assert.throws(() => access.check(id), AccessUnavailable);
  assert.equal(closed(), 1);
});

test('[PBT-44] decline and missing browsers consume the offer without retrying login', async t => {
  const {access, launches} = fixture(t, true);
  const declined = access.offerFor(url)!;
  await access.end();
  await assert.rejects(access.start(declined, signal), AccessUnavailable);
  assert.deepEqual(launches, []);
  const offer = access.offerFor(url)!;
  await assert.rejects(access.start(offer, signal), /No visible browser/);
  await assert.rejects(access.start(offer, signal), AccessUnavailable);
  assert.deepEqual(launches, ['chrome', 'msedge']);
});
