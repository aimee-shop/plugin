import type { JSHandle } from 'playwright-core';
import type { Probe } from './attribution.ts';
import { publicStylesheet } from './site-egress.ts';

// Parse with Chromium's CSS parser in a document without a browsing context.
// Its imports resolve against the sheet URL, but cannot make browser requests.
function collect(api: Probe, {sources, level}: {sources: [string, string][]; level: number}) {
  const available = new Map(sources);
  const pending = new Set<string>();
  const parsed = new Map<string, CSSRuleList>();
  function visit(sheet: CSSStyleSheet, depth: number) {
    if (sheet.disabled || (sheet.media.length && !matchMedia(sheet.media.mediaText).matches)) return;
    let rules: CSSRuleList;
    try { rules = api.sheets.get(sheet) ?? sheet.cssRules; }
    catch {
      const url = sheet.href;
      if (!url || !Object.isExtensible(sheet) || Object.hasOwn(sheet,'cssRules')) return;
      // Keep each import level separate even when a URL is also a
      // top-level link. Sharing its rule objects could make a cycle.
      const css = depth === level ? available.get(url) : undefined;
      if (css === undefined) {
        pending.add(url);
        return;
      }
      if (!parsed.has(url)) {
        const doc = document.implementation.createHTMLDocument('');
        const base = doc.createElement('base');
        base.href = url;
        const style = doc.createElement('style');
        style.textContent = css;
        doc.head.append(base, style);
        if (!style.sheet) return;
        parsed.set(url, style.sheet.cssRules);
      }
      rules = parsed.get(url)!;
      api.sheets.set(sheet, rules);
    }
    if (api.sheets.has(sheet)) depth++;
    if (depth > 1) return;
    for (const rule of rules) {
      if (rule instanceof CSSImportRule && rule.styleSheet) {
        visit(rule.styleSheet, depth);
      }
    }
  }
  for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) visit(sheet, 0);
  return [...pending];
}

// One cache per readPage, including failures and all viewport widths. Limit
// fan-out as well as individual responses on pages with many linked sheets.
export async function prepareStylesheets(probe: JSHandle<Probe>, cache: Map<string, string | undefined>) {
  let pending = await probe.evaluate(collect, {sources:[], level:-1});
  for (let depth = 0; depth <= 1 && pending.length; depth++) {
    const sources: [string, string][] = [];
    await Promise.all(pending.map(async url => {
      if (!cache.has(url)) {
        if (cache.size >= 16) return;
        cache.set(url, undefined);
        cache.set(url, await publicStylesheet(url).catch(() => undefined));
      }
      const css = cache.get(url);
      if (css !== undefined) sources.push([url, css]);
    }));
    if (!sources.length) break;
    pending = await probe.evaluate(collect, {sources, level:depth});
  }
}
