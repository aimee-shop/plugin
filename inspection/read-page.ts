/// <reference lib="dom" />
import type { Page, Request, Response } from 'playwright-core';
import { isHttpPage, isLayoutAsset, points, type Capture } from './capture.ts';
import { inspector, loginFields, measure } from './measure.ts';
import { prepareStylesheets } from './stylesheets.ts';
import { ASSET_TIMEOUT_MS } from './site-egress.ts';

export type PageSide = 'page' | 'reference' | 'target';
export type ReadScope = {region: string; widths?: number[]; signed: boolean};
type CaptureCode = 'invalid-selector' | 'no-match' | 'multiple-matches' | 'http-error' | 'page-load-failed';

export class PageReadError extends Error {
  site?: string;
  offer?: string;
  readonly side: PageSide;
  readonly status: 'access-required' | 'capture-failed' | 'unreliable' | 'page-error';
  readonly reason?: string;
  readonly code?: CaptureCode;
  constructor(side: PageSide, status: PageReadError['status'], reason?: string, code?: CaptureCode) {
    super(reason
      ? status === 'capture-failed' ? reason : reason + ' Use the existing signed-in browser or mark checks unverified.'
      : status === 'access-required'
      ? 'Open this page in your existing browser for inspection.'
      : 'Could not measure the page. Check that it loads and the selector matches one region.');
    this.side = side;
    this.status = status;
    this.reason = reason;
    this.code = code;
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
  const origin = new URL(url).origin;
  const failure = (status: 'unreliable' | 'page-error', reason: string, code?: CaptureCode) =>
    new PageReadError(side, scope.signed ? status : 'capture-failed', reason, code);
  const httpFailure = (status: number) => failure('page-error', `Page returned HTTP ${status}.`, 'http-error');
  let navigated = false;
  let redirected = false;
  let denied = false;
  let httpError: number | undefined;
  async function checkAccess() {
    const current = new URL(page.url());
    if (!denied && scope.signed && current.origin !== origin) {
      throw failure('unreliable', 'Navigation left the approved origin.');
    }
    if (denied || (scope.signed && !httpError && /\/(?:log-?in|sign-?in)\/?$/i.test(current.pathname)) || await isAccessGate(page)) {
      throw new PageReadError(side, 'access-required', scope.signed ? 'The sign-in gate returned.' : undefined);
    }
  }
  const pending = new Set<Request>();
  let failed = false;
  let resume: (() => void) | undefined;
  const start = (request: Request) => { if (isLayoutAsset(request)) pending.add(request); };
  const finish = (request: Request) => {
    if (pending.delete(request) && !pending.size) resume?.();
  };
  const fail = (request: Request) => {
    if (isLayoutAsset(request)) {
      failed = true;
      resume?.();
    }
  };
  const count = (response: Response) => {
    const request = response.request();
    if (scope.signed && response.status() >= 400) fail(request);
    if (!request.isNavigationRequest() || request.frame() !== page.mainFrame()) return;
    const status = response.status();
    if (status >= 300 && status < 400) redirected = true;
    else loads++;
    if (scope.signed && new URL(request.url()).origin !== origin) return;
    // Chromium can reject goto before committing an empty HTTP error page.
    if (status >= 400) httpError = status;
    if (status === 401 || (!scope.signed && [403,407].includes(status)) ||
        response.headers()['cf-mitigated'] === 'challenge') denied = true;
  };
  page.on('response', count);
  if (scope.signed) {
    page.on('request', start);
    page.on('requestfinished', finish);
    page.on('requestfailed', fail);
  }
  try {
    const [first, ...rest] = points(scope);
    const viewport = page.viewportSize();
    if (!viewport) throw failure('unreliable', 'Viewport unavailable.');
    await page.setViewportSize({...viewport, width:first.width});
    const response = await page.goto(url, {waitUntil:'domcontentloaded', timeout:15000});
    navigated = true;
    await checkAccess();
    if (response && !response.ok()) throw httpFailure(response.status());
    if (!response || !isHttpPage(new URL(page.url()))) {
      throw failure('page-error', 'No page response.', 'page-load-failed');
    }
    const initialLoads = loads;
    if (scope.signed) {
      // DOMContentLoaded can precede stylesheet and image completion.
      try { await page.waitForLoadState('load', {timeout:ASSET_TIMEOUT_MS}); }
      catch { throw failure('unreliable', 'Page assets did not finish loading.'); }
    }
    // Client-side history updates are not document loads.
    const timeOrigin = await page.evaluate(() => performance.timeOrigin);
    const sheets = new Map<string, string | undefined>();
    for (const {width} of [first, ...rest]) {
      if (width !== first.width) await page.setViewportSize({...viewport, width});
      await checkAccess();
      const matches = await page.evaluate(region => {
        try { return document.querySelectorAll(region).length; }
        catch (error) {
          if (error instanceof DOMException && error.name === 'SyntaxError') return null;
          throw error;
        }
      }, scope.region);
      if (matches === null) throw failure('page-error', 'Invalid CSS selector. Check its syntax.', 'invalid-selector');
      if (!matches) throw failure('page-error', 'The selector matched no elements.', 'no-match');
      if (matches > 1) {
        throw failure('page-error', `The selector matched ${matches} elements. Select one region.`, 'multiple-matches');
      }
      const probe = withStyles ? await inspector(page) : undefined;
      try {
        // The MCP server can reuse the expanded sample, including on a
        // subsequent compare by handle. The interactive trial stays at 25.
        let sample = await measure(page, scope.region, probe, undefined, 6);
        // A responsive image may still report complete for its old source.
        // Wait for actual transfers and discard the provisional geometry.
        if (pending.size && !failed) {
          await new Promise<void>(resolve => {
            const timer = setTimeout(resolve, ASSET_TIMEOUT_MS);
            resume = () => { clearTimeout(timer); resolve(); };
          });
          resume = undefined;
          if (failed || pending.size) throw failure('unreliable', 'Layout assets failed or timed out.');
          sample = await measure(page, scope.region, probe, undefined, 6);
        }
        // On unsigned pages a render-blocking sheet can join document.styleSheets
        // after DOMContentLoaded, while measure waits for fonts and stable layout.
        if (probe) await prepareStylesheets(probe, sheets);
        await checkAccess();
        // A stable box can still be unstyled. Reject the entire read before
        // committing any width to the comparison cache, including decode errors.
        if (scope.signed && (failed || pending.size || sample.width !== width || sample.missing.includes('fonts/layout timeout') ||
            await page.evaluate(() =>
              [...document.fonts].some(font => font.status === 'error') ||
              [...document.querySelectorAll<HTMLLinkElement>('link[rel~=stylesheet]')].some(link =>
                !link.disabled && matchMedia(link.media || 'all').matches && !link.sheet) ||
              [...document.images].some(img => img.currentSrc && img.complete && !img.naturalWidth)
            ))) throw failure('unreliable', 'Could not verify layout, fonts or images.');
        if (sample.width !== width) sample.missing.push('requested width unavailable');
        await visit({key:String(width), sample, probe});
      } finally {
        await probe?.dispose();
      }
      if (loads !== initialLoads || await page.evaluate(() => performance.timeOrigin) !== timeOrigin) {
        await checkAccess();
        throw failure('unreliable', 'The document changed during measurement.');
      }
    }
    return loads;
  } catch (error) {
    // A gate can appear while assets settle. Check it before treating
    // a timeout or other failed measurement as local to this page.
    if (error instanceof PageReadError && (!scope.signed || error.status === 'access-required')) throw error;
    try { await checkAccess(); }
    catch (gate) {
      if (gate instanceof PageReadError && gate.status === 'access-required') throw gate;
    }
    if (error instanceof PageReadError) throw error;
    // Playwright errors can include full navigation URLs and document excerpts.
    if (httpError) throw httpFailure(httpError);
    if (redirected) throw failure('unreliable', 'Could not verify the redirect destination.', 'page-load-failed');
    if (!navigated) {
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      throw failure('page-error', timedOut ? 'Page load timed out.' : 'Navigation failed. The page could not load.',
        'page-load-failed');
    }
    throw failure('page-error', 'The page loaded but could not be measured.');
  } finally {
    page.off('response', count);
    page.off('request', start);
    page.off('requestfinished', finish);
    page.off('requestfailed', fail);
  }
}
