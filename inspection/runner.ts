import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type LaunchOptions, type Page } from 'playwright-core';
import { publicAsset, siteEgress } from './site-egress.ts';
import { isHttpRead, isLayoutAsset, isLocalRead } from './capture.ts';

const removeProfile = (path: string) => rm(path, {recursive:true, force:true, maxRetries:3});

type BrowserOptions = Pick<LaunchOptions, 'proxy' | 'args' | 'chromiumSandbox'>;

async function launch(options: BrowserOptions) {
  for (const channel of ['chrome', 'msedge']) {
    // Own both directories even if Playwright cannot find the channel executable.
    const profile = await mkdtemp(join(tmpdir(), 'aimee-inspection-'));
    try {
      const context = await chromium.launchPersistentContext(profile, {
        ...options,
        channel, headless:true, artifactsDir:profile, acceptDownloads:false, serviceWorkers:'block',
      });
      return {context, profile};
    } catch {
      await removeProfile(profile);
    }
  }
  throw new Error('Cannot launch Google Chrome or Microsoft Edge. Check that either browser is installed and can run locally.');
}

async function withContext<T>(
  run: (context: BrowserContext) => Promise<T>,
  options: BrowserOptions = {},
  signal?: AbortSignal,
): Promise<T> {
  signal?.throwIfAborted();
  const {context, profile} = await launch(options);
  let closing: Promise<void> | undefined;
  const close = () => closing ??= context.close();
  const abort = () => { void close().catch(() => {}); };
  signal?.addEventListener('abort', abort, {once:true});
  try {
    signal?.throwIfAborted();
    await context.routeWebSocket('**/*', socket => socket.close());
    return await run(context);
  } finally {
    signal?.removeEventListener('abort', abort);
    try {
      await close();
    } finally {
      await removeProfile(profile);
    }
  }
}

export function withInspectionPages<T>(run: (reference: Page, target: Page) => Promise<T>): Promise<T> {
  return withContext(async context => {
    await context.route('**/*', route => isLocalRead(route.request()) ? route.continue() : route.abort());
    const reference = context.pages()[0] ?? await context.newPage();
    return run(reference, await context.newPage());
  });
}

const safeBrowserArgs = ['--disable-quic','--force-webrtc-ip-handling-policy=disable_non_proxied_udp'];

export async function withReadOnlyPage<T>(
  url: string, run: (page: Page) => Promise<T>, options: {signal: AbortSignal},
) {
  options.signal.throwIfAborted();
  const egress = await siteEgress(url);
  try {
    return await withContext(async context => {
      const page = context.pages()[0] ?? await context.newPage();
      context.on('page', other => { void other.close().catch(() => {}); });
      await context.route('**/*', route => isHttpRead(route.request()) ? route.continue() : route.abort());
      return run(page);
    }, {proxy:{...egress.proxy, bypass:'<-loopback>'}, args:safeBrowserArgs, chromiumSandbox:true}, options.signal);
  } finally {
    egress.close();
  }
}

// The only interactive window. Never persist or export the context's state.
// Keep the proxy pinned even during login, including on HTTP redirects.
export async function openStorefront(url: string, signal: AbortSignal, onClosed: () => void) {
  const origin = new URL(url).origin;
  if (new URL(url).protocol !== 'https:') throw new Error('HTTPS required');
  const egress = await siteEgress(url, true);
  let browser;
  try {
    for (const channel of ['chrome', 'msedge']) {
      signal.throwIfAborted();
      try {
        browser = await chromium.launch({
          channel, headless:false, chromiumSandbox:true, timeout:8000,
          proxy:{...egress.proxy, bypass:'<-loopback>'},
          // Do not coalesce an approved TLS tunnel across hostnames.
          args:[...safeBrowserArgs, '--disable-http2'],
        });
        break;
      } catch { /* Try the other installed channel only on launch failure. */ }
    }
    if (!browser) throw new Error('No visible browser');
  } catch (error) {
    egress.close();
    throw error;
  }

  const owned = browser;
  const assets = new AbortController();
  let closing: Promise<void> | undefined;
  function close() {
    if (!closing) {
      assets.abort();
      egress.close();
      closing = owned.close().catch(() => {});
    }
    return closing;
  }
  const abort = () => { void close(); };
  signal.addEventListener('abort', abort, {once:true});
  try {
    signal.throwIfAborted();
    const context = await owned.newContext({acceptDownloads:false, serviceWorkers:'block'});
    await context.routeWebSocket('**/*', socket => socket.close());
    const page = await context.newPage();
    context.on('page', other => { void other.close().catch(() => {}); });
    page.once('close', onClosed);
    owned.once('disconnected', onClosed);
    let interactive = true;
    await context.route('**/*', async route => {
      const request = route.request();
      const destination = new URL(request.url());
      if (destination.origin !== origin && request.method() === 'GET' && isLayoutAsset(request)) {
        try {
          const headers = request.headers();
          const cors = request.resourceType() === 'font' || headers.origin || headers['sec-fetch-mode'] === 'cors';
          const asset = await publicAsset(request.url(), cors ? origin : undefined, assets.signal);
          await route.fulfill(asset);
        } catch {
          await route.abort().catch(() => {});
        }
        return;
      }
      const allowed = destination.origin === origin && !destination.username && !destination.password &&
        (isHttpRead(request) || (interactive && request.method() === 'POST'));
      return allowed ? route.continue() : route.abort();
    });
    // Do not probe, snapshot or log the page while the person signs in.
    await page.goto(url, {waitUntil:'domcontentloaded', timeout:15000});
    if (new URL(page.url()).origin !== origin || page.isClosed()) throw new Error('Unsupported sign-in');
    return {
      close,
      async read<T>(run: (page: Page) => Promise<T>) {
        interactive = false;
        // Discard the interactive document before retrying the original URL.
        try {
          await page.goto('about:blank');
        } catch (error) {
          // A failed navigation can commit Chromium's error document after
          // goto rejects. Let the pending reset finish before the next read.
          if (!/^(?:chrome|edge)-error:/.test(page.url())) throw error;
          await page.waitForURL('about:blank', {timeout:1500});
        }
        return run(page);
      },
    };
  } catch (error) {
    await close();
    throw error;
  } finally {
    signal.removeEventListener('abort', abort);
  }
}
