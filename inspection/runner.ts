import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type LaunchOptions, type Page, type Route } from 'playwright-core';
import { siteEgress } from './site-egress.ts';
import { isHttpRead, isLocalRead } from './capture.ts';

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
