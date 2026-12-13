/// <reference lib="dom" />
import type { Page, Response } from 'playwright-core';
import { isHttpPage, points, type Capture } from './capture.ts';
import { inspector, loginFields, measure } from './measure.ts';

export type PageSide = 'page' | 'reference' | 'target';
export type ReadScope = {region: string; widths?: number[]};

export class PageReadError extends Error {
  selectorMiss = false;
  site?: string;
  offer?: string;
  readonly side: PageSide;
  readonly status: 'access-required' | 'capture-failed';
  constructor(side: PageSide, status: PageReadError['status']) {
    super(status === 'access-required'
      ? 'Open this page in your existing browser for inspection.'
      : 'Could not measure the page. Check that it loads and the selector matches one region.');
    this.side = side;
    this.status = status;
  }
}

async function isAccessGate(page: Page) {
  const {pathname} = new URL(page.url());
  if (pathname.startsWith('/cdn-cgi/access/')) return true;
  return page.evaluate(fields => {
    const visibility = {opacityProperty:true, visibilityProperty:true};
    if (Array.from(document.querySelectorAll(fields)).some(el => el.checkVisibility(visibility))) {
      return true;
    }
    const headings = Array.from(document.querySelectorAll('h1,[role=heading][aria-level="1"]'))
      .filter(el => el.checkVisibility(visibility));
    return [document.title, ...headings.map(el => el.textContent ?? '')].some(text =>
      /^(?:access denied|forbidden|authentication required|sign in(?: to continue)?|log ?in|verify you are human|just a moment)[.!\s]*$/i
        .test(text.trim()),
    );
  }, loginFields);
}

// Open once at the first requested width and measure the same document at every width.
export async function readPage(
  page: Page, side: PageSide, url: string, scope: ReadScope, withStyles: boolean,
  visit: (capture: Capture) => Promise<void>,
) {
  let loads = 0;
  const count = (response: Response) => {
    const request = response.request();
    if (request.isNavigationRequest() && (response.status() < 300 || response.status() >= 400) &&
        request.frame() === page.mainFrame()) loads++;
  };
  page.on('response', count);
  try {
    const [first, ...rest] = points(scope);
    const viewport = page.viewportSize();
    if (!viewport) throw new PageReadError(side, 'capture-failed');
    await page.setViewportSize({...viewport, width:first.width});
    const response = await page.goto(url, {waitUntil:'domcontentloaded', timeout:15000});
    if (response && ([401,403,407].includes(response.status()) || response.headers()['cf-mitigated'] === 'challenge')) {
      throw new PageReadError(side, 'access-required');
    }
    if (await isAccessGate(page)) throw new PageReadError(side, 'access-required');
    if (!response?.ok() || !isHttpPage(new URL(page.url()))) throw new PageReadError(side, 'capture-failed');
    const initialLoads = loads;
    // Client-side history updates are not document loads.
    const timeOrigin = await page.evaluate(() => performance.timeOrigin);
    for (const {width} of [first, ...rest]) {
      if (width !== first.width) await page.setViewportSize({...viewport, width});
      if (await isAccessGate(page)) throw new PageReadError(side, 'access-required');
      if (!await page.evaluate(region => document.querySelectorAll(region).length === 1, scope.region)) {
        const error = new PageReadError(side, 'capture-failed');
        error.selectorMiss = true;
        throw error;
      }
      const probe = withStyles ? await inspector(page) : undefined;
      try {
        // The MCP server can reuse the expanded sample, including on a
        // subsequent compare by handle. The interactive trial stays at 25.
        const sample = await measure(page, scope.region, probe, undefined, 6);
        if (await isAccessGate(page)) throw new PageReadError(side, 'access-required');
        if (sample.width !== width) sample.missing.push('requested width unavailable');
        await visit({key:String(width), sample, probe});
      } finally {
        await probe?.dispose();
      }
      if (loads !== initialLoads || await page.evaluate(() => performance.timeOrigin) !== timeOrigin) {
        throw new PageReadError(side, 'capture-failed');
      }
    }
    return loads;
  } catch (error) {
    if (error instanceof PageReadError) throw error;
    if (await isAccessGate(page).catch(() => false)) throw new PageReadError(side, 'access-required');
    // Playwright errors can include full navigation URLs and document excerpts.
    throw new PageReadError(side, 'capture-failed');
  } finally {
    page.off('response', count);
  }
}
