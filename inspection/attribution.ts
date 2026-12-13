/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import type * as Inspector from '@aimee.shop/blocks/inspect';
import type { BlockDefinition } from '@aimee.shop/blocks/definitions';

type Cause = {node: Element; property: string};
export type Probe = typeof Inspector & {
  clips: WeakMap<Element, Cause>;
  parts: Record<string, Record<string, string>>;
};

// The packaged CJS server has both assets beside its entry point. Source
// tests use the same pinned Blocks package without building a plugin first.
function assets() {
  if (!import.meta.url) {
    return {
      script:readFileSync(join(__dirname, 'inspect.iife.js'), 'utf8'),
      parts:JSON.parse(readFileSync(join(__dirname, 'parts.json'), 'utf8')),
    };
  } else {
    const local = createRequire(import.meta.url);
    const path = local.resolve('@aimee.shop/blocks/inspect.iife.js');
    const definitions: Record<string, BlockDefinition> = local(join(dirname(path), 'definitions/index.js')).BLOCK_DEFINITIONS;
    const parts = Object.fromEntries(Object.entries(definitions).map(([type, definition]) => [
      type, Object.fromEntries(definition.parts.map(part => [part.className, part.name])),
    ]));
    return {script:readFileSync(path, 'utf8'), parts};
  }
}
const {script, parts} = assets();
export const inspectionBundle = '(() => {\n' + script +
  '\nreturn {...aimeeBlocksInspect, clips:new WeakMap(), parts:' + JSON.stringify(parts) + '}; })()';

export type Owner = {
  origin: Inspector.StyleOrigin | 'unknown';
  computed: string;
  declaration?: {
    property: string;
    value: string;
    selector: string;
    layer: string | null;
    important: boolean;
    ancestor?: boolean;
    scopeBlockId?: string;
    variables?: {name: string; origin: Inspector.StyleOrigin}[];
  };
  blocks: number;
  section: boolean;
  entry: boolean;
  entryId?: string;
  sectionId?: string;
  blockId?: string;
  blockType?: string;
  part?: string;
  unreadable: number;
  unsupported: boolean;
};

type Query = {region: string; selectors: string[]; index: number; styles: string[]; depth: number};

// Runs entirely in the page. Never return file URLs, arbitrary attributes,
// full rule text, custom property values or the raw Blocks inspection.
export function explainInPage(api: Probe, {region, selectors, index, styles, depth}: Query) {
  const root = document.querySelector(region)!;
  const controls = root.querySelectorAll(selectors[0]);
  let node = index === 0 ? root : index <= controls.length ? controls[index - 1]
    : root.querySelectorAll(selectors[1])[index - controls.length - 1];
  for (let i = 0; i < depth; i++) {
    if (node === root || !node.parentElement) return {};
    node = node.parentElement;
  }
  const {blocks, source} = api.inspectElement(node);
  const block = blocks[0];
  const id = (value?: string | null) => value && /^[\w-]{1,100}$/.test(value) ? value : undefined;
  const entryId = id(source?.entryId);
  const sectionId = id(blocks.find(b => b.sectionId)?.sectionId);
  const blockId = id(block?.blockId);
  const blockType = id(block?.blockType);
  const catalog = blockType && Object.hasOwn(api.parts, blockType) ? api.parts[blockType] : {};
  const part = Array.from(node.classList).map(name => Object.hasOwn(catalog,name) ? catalog[name] : undefined).find(Boolean);
  const ownership = {
    blocks:blocks.length, section:!!sectionId, entry:!!entryId,
    ...(entryId && {entryId}), ...(sectionId && {sectionId}),
    ...(blockId && {blockId}), ...(blockType && {blockType}), ...(part && {part}),
  };

  const cause = (key: string): Cause | undefined => {
    if (key !== 'visible' && key !== 'clipping') return {node, property:key};
    const clip = api.clips.get(node);
    if (clip || key === 'clipping') return clip;
    if (getComputedStyle(node).visibility !== 'visible') return {node, property:'visibility'};
    for (let el: Element | null = node; el; el = el.parentElement) {
      const css = getComputedStyle(el);
      if (css.display === 'none') return {node:el, property:'display'};
      if (css.opacity === '0') return {node:el, property:'opacity'};
    }
  };
  const requested = new Map<string, Cause>();
  for (const key of styles) {
    const target = cause(key);
    if (target) requested.set(key, target);
  }
  if (!requested.size) return {};
  const properties = [...new Set(Array.from(requested.values(), value => value.property))];
  const results = new Map<Element, Inspector.StyleExplanations>();
  const inspect = (el: Element) => {
    if (!results.has(el)) results.set(el, api.explainStyles(el, {properties}));
    return results.get(el)!;
  };

  // Blocks handles layers, media and supports, but skips container and scope
  // rules. Keep only possible competitors, including nested declarations.
  type Conditional = {selector: string; style: CSSStyleDeclaration; scope?: CSSScopeRule};
  const conditional: Conditional[] = [];
  const walk = (rules: CSSRuleList, uncertain = false, parent = '', scope?: CSSScopeRule) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSMediaRule && !matchMedia(rule.conditionText).matches) continue;
      if (rule instanceof CSSSupportsRule && !CSS.supports(rule.conditionText)) continue;
      if (rule instanceof CSSImportRule && rule.styleSheet) {
        if (!rule.media.length || matchMedia(rule.media.mediaText).matches) sheetRules(rule.styleSheet);
      } else if (rule instanceof CSSStyleRule) {
        const child = rule.selectorText;
        const selector = !parent ? child : child.includes('&') ? child.replaceAll('&', () => ':is(' + parent + ')')
          : ':is(' + parent + ') :is(' + child + ')';
        if (uncertain) conditional.push({selector, style:rule.style, scope});
        if (rule.cssRules.length) walk(rule.cssRules, uncertain, selector, scope);
      } else if (rule instanceof CSSNestedDeclarations && parent) {
        conditional.push({selector:parent, style:rule.style, scope});
      } else if (rule instanceof CSSScopeRule) {
        walk(rule.cssRules, true, parent, rule);
      } else if (rule instanceof CSSGroupingRule) {
        walk(rule.cssRules, uncertain || rule instanceof CSSContainerRule, parent, scope);
      }
    }
  };
  function sheetRules(sheet: CSSStyleSheet) {
    if (sheet.disabled || (sheet.media.length && !matchMedia(sheet.media.mediaText).matches)) return;
    let rules: CSSRuleList;
    try { rules = sheet.cssRules; } catch { return; } // Counted by Blocks.
    walk(rules);
  }
  for (const sheet of [...Array.from(document.styleSheets), ...document.adoptedStyleSheets]) sheetRules(sheet);

  // A conditional logical longhand can override the physical measurement
  // even though CSSOM lists it under a different name.
  const logicalAlias = (el: Element, property: string) => {
    const inset = ['top','left','bottom','right'].includes(property);
    if (!inset && !/^(?:padding-|margin-|width$|height$|overflow-[xy]$)/.test(property)) return;
    const {writingMode, direction} = getComputedStyle(el);
    const horizontal = writingMode === 'horizontal-tb';
    if (property === 'width' || property === 'height') {
      return (property === 'width') === horizontal ? 'inline-size' : 'block-size';
    }
    if (property.startsWith('overflow-')) {
      return (property === 'overflow-x') === horizontal ? 'overflow-inline' : 'overflow-block';
    }
    const [family, side] = inset ? ['inset',property] : property.split('-');
    const inline = (side === 'left' || side === 'right') === horizontal;
    const forward = inline ? (direction === 'ltr') !== (writingMode === 'sideways-lr') : !writingMode.endsWith('-rl');
    const start = (side === 'top' || side === 'left') === forward;
    return family + (inline ? '-inline-' : '-block-') + (start ? 'start' : 'end');
  };

  const competes = (el: Element, property: string, winner?: Inspector.StyleExplanation) =>
    conditional.some(({selector, style, scope}) => {
      // A var() shorthand can expose an empty longhand value in CSSOM.
      const keys = Array.from(style);
      const alias = logicalAlias(el, property);
      const competesForProperty = keys.some(key => {
        if (key !== property && key !== alias && !(key === 'all' && !property.startsWith('--'))) return false;
        const important = style.getPropertyPriority(key) === 'important';
        if (!winner || important !== winner.important) return !winner || important;
        return !!winner.selector; // Inline wins at equal importance.
      });
      if (!competesForProperty) return false;
      try {
        if (!scope) return el.matches(selector);
        const start = scope.start ? el.closest(scope.start) : scope.parentStyleSheet?.ownerNode?.parentElement;
        if (!start) return !scope.start && el.matches(selector);
        const end = scope.end && el.closest(scope.end);
        if (end && start.contains(end)) return false;
        if (!selector.includes(':scope') && !selector.includes('&')) return el.matches(selector);
        return start === el ? el.matches(selector) : Array.from(start.querySelectorAll(selector)).includes(el);
      } catch { return true; }
    });

  const safeValue = (property: string, value: string) => {
    if (property.startsWith('grid-template-')) value = value.replace(/\[[^\]]*\] */g,'').trim();
    return property !== 'font-family' && value.length <= 240 && !/url\s*\(|attr\s*\(|\/\*/i.test(value) &&
      /^[\w\s.,#%()+*/-]+$/.test(value) ? value : 'withheld';
  };
  const safeSelector = (selector?: string) => {
    if (!selector) return 'inline';
    const simple = selector.replace(/\[data-aimee-(?:block-id|block-type|section-id)="[\w-]{1,100}"\]/g,'');
    return selector.length <= 300 && /^[\w\s.#:,()>+*~-]*$/.test(simple) ? selector : 'withheld';
  };
  const inherited = new Set(['color','visibility','font-size','font-style','font-family','font-weight',
    'line-height','letter-spacing','text-align','text-transform','white-space','overflow-wrap']);
  const owners: Record<string, Owner> = {};
  for (const [key, target] of requested) {
    const {property} = target;
    const computed = getComputedStyle(target.node).getPropertyValue(property);
    let el = target.node;
    const {unreadable, properties:own} = inspect(el);
    let winner = own.find(item => item.property === property);
    let unsupported = competes(el, property, winner);
    while (!winner && !unsupported && inherited.has(property) && el.parentElement &&
        getComputedStyle(el.parentElement).getPropertyValue(property) === computed) {
      el = el.parentElement;
      winner = inspect(el).properties.find(item => item.property === property);
      unsupported = competes(el, property, winner);
    }
    // A conditional custom property on an ancestor can change the token
    // source even when the consuming declaration itself is unconditional.
    const variables = winner?.variables ?? [];
    const names = new Set(variables.map(v => v.name));
    for (const match of winner?.value.matchAll(/var\(\s*(--[\w-]+)/g) ?? []) names.add(match[1]);
    for (let from: Element | null = el; names.size && from; from = from.parentElement) {
      for (const name of names) if (competes(from, name)) unsupported = true;
    }
    const owner: Owner = {
      ...ownership, computed:safeValue(property, computed), origin:'unknown', unreadable:unreadable.length, unsupported,
    };
    if (winner && !unsupported && !unreadable.length) {
      owner.origin = winner.origin;
      // A parent block can style parts of a nested block. Preserve both
      // identities, and don't guess a scope for a multi-block selector.
      const scopes = new Set(Array.from(winner.selector?.matchAll(/\[data-aimee-block-id="([\w-]{1,100})"\]/g) ?? [],
        match => match[1]));
      const scopeBlockId = winner.layer === 'aimee-block-css' && scopes.size === 1 ? [...scopes][0] : undefined;
      owner.declaration = {
        property, value:safeValue(property, winner.value), selector:safeSelector(winner.selector),
        layer:winner.layer === null ? null : id(winner.layer) ?? 'withheld', important:winner.important,
        ...(el !== node && {ancestor:true}),
        ...(scopeBlockId && {scopeBlockId}),
        ...(variables.length && {variables:variables.map(({name,origin}) => ({name:id(name) ?? 'withheld',origin}))}),
      };
    }
    owners[key] = owner;
  }
  return owners;
}
