import type { Page, Frame, Request, Route } from 'playwright-core';
import { controls, inspector, measure, type Sample } from './measure.ts';

export type Selection = {
  page: Page;
  revision: string;
  environment: string;
};
export type State = 'rest' | 'hover' | 'click' | 'keyboard';
export type Scope = {
  region: string;
  widths?: number[];
  minWidths?: number[];
  reloadAt?: number;
  states?: State[];
  // Explicit, reviewed disclosure button. Ordinal zero is the region.
  trigger?: number;
};
export type Capture = { key: string; sample: Sample; probe?: Awaited<ReturnType<typeof inspector>> };

export function points(scope: Scope) {
  const widths = new Set(scope.widths ?? [390,1440]);
  for (const min of scope.minWidths ?? []) {
    widths.add(Math.ceil(min) - 1);
    widths.add(Math.ceil(min));
  }
  if (scope.reloadAt !== undefined) widths.add(scope.reloadAt);
  if (!widths.size || widths.size > 16 || [...widths].some(w => !Number.isInteger(w) || w < 1 || w > 8192)) {
    throw new Error('Select 1-16 distinct CSS viewport widths');
  }
  const points = [...widths].sort((a,b) => a-b).map(width => ({width, reload:false}));
  if (scope.reloadAt !== undefined) points.push({width:scope.reloadAt, reload:true});
  return points;
}

export function isHttpPage(url: URL) {
  return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
}

function local(url: URL) {
  return isHttpPage(url) && ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
}

export function isLayoutAsset(request: Request) {
  return ['stylesheet','font','image'].includes(request.resourceType());
}

export function isHttpRead(request: Request) {
  return isHttpPage(new URL(request.url())) && ['GET','HEAD'].includes(request.method());
}

export function isLocalRead(request: Request) {
  return isHttpRead(request) && local(new URL(request.url()));
}

export function checkLocal(page: Page) {
  if (page.url() !== 'about:blank' && !local(new URL(page.url()))) throw new Error('Select dedicated local pages');
}

async function interact(page: Page, scope: Scope, state: State, read: (missing?: string) => Promise<void>) {
  if (state === 'rest') return read();
  const menu = page.locator(scope.region).locator(controls).nth((scope.trigger ?? 0) - 1);
  if (!scope.trigger || scope.trigger < 1 || scope.trigger > 24 || !await menu.isVisible() ||
      !await menu.evaluate(el => el.matches('button[type=button][aria-controls][aria-expanded=false]:enabled')
         && !(el as HTMLButtonElement).form && !!document.getElementById(el.getAttribute('aria-controls')!))) {
    return read('disclosure unavailable');
  }
  const focus = await page.evaluateHandle(() => document.activeElement);
  const position = await page.evaluate(() => [scrollX, scrollY]);
  try {
    if (state === 'hover') await menu.hover({timeout:1500});
    if (state === 'click') await menu.click({timeout:1500});
    if (state === 'keyboard') {
      await menu.focus({timeout:1500});
      await menu.press('Enter',{timeout:1500});
    }
    await read();
  } finally {
    const viewport = page.viewportSize()!;
    await page.mouse.move(viewport.width - 1, viewport.height - 1);
    if (await menu.getAttribute('aria-expanded',{timeout:1000}) === 'true') {
      await page.keyboard.press('Escape');
      if (await menu.getAttribute('aria-expanded',{timeout:1000}) === 'true') await menu.click({timeout:1000});
    }
    await page.mouse.move(viewport.width - 1, viewport.height - 1);
    await page.evaluate(({focus,position}) => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      if (focus instanceof HTMLElement) focus.focus({preventScroll:true});
      scrollTo({left:position[0],top:position[1],behavior:'instant'});
    },{focus,position});
    await focus.dispose();
  }
}

export async function capture(page: Page, scope: Scope, aimee: boolean, visit: (item: Capture) => Promise<void>) {
  checkLocal(page);
  const original = page.viewportSize();
  if (!original) throw new Error('A resizable local viewport is required');
  let loads = 0, reloaded = false, blocked = false;
  const selected = page.url();
  const guard = async (route: Route) => {
    const request = route.request();
    if (!isLocalRead(request) ||
        (request.isNavigationRequest() && request.url() !== selected.split('#')[0])) {
      blocked = true;
      await route.abort();
    } else await route.fallback();
  };
  await page.route('**/*',guard);
  const count = (frame: Frame) => { if (frame === page.mainFrame()) loads++; };
  page.on('framenavigated',count);
  try {
    for (const {width,reload} of points(scope)) {
      await page.setViewportSize({...original,width});
      if (reload) {
        if (page.url() === 'about:blank') throw new Error('Reload needs a loopback document');
        reloaded = true;
        await page.reload({timeout:5000});
        checkLocal(page);
      }
      const probe = aimee ? await inspector(page) : undefined;
      try {
        for (const state of new Set<State>(['rest', ...scope.states ?? []])) {
          await interact(page,scope,state,async missing => {
            const sample = await measure(page,scope.region,probe,scope.trigger);
            if (missing) sample.missing.push(missing);
            if (sample.width !== width) sample.missing.push('requested width unavailable');
            const key = width + (reload ? '/load' : '') + (state === 'rest' ? '' : '/' + state);
            await visit({key,sample,probe});
          });
        }
      } finally { await probe?.dispose(); }
    }
  } finally {
    try {
      await page.setViewportSize(original);
      if (reloaded) await page.reload({timeout:5000});
    } finally {
      page.off('framenavigated',count);
      await page.unroute('**/*',guard);
    }
  }
  if (blocked || loads !== (reloaded ? 2 : 0)) throw new Error('Unexpected request or navigation');
  return loads;
}
