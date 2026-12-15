/// <reference lib="dom" />
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import type * as Inspector from '@aimee.shop/blocks/inspect';
import type { BlockDefinition } from '@aimee.shop/blocks/definitions';

type Cause = {node: Element; property: string};
export type Probe = typeof Inspector & {
  sheets: Map<CSSStyleSheet, CSSRuleList>;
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
  '\nreturn {...aimeeBlocksInspect, sheets:new Map(), clips:new WeakMap(), parts:' + JSON.stringify(parts) + '}; })()';

export type Owner = {
  origin: Inspector.StyleOrigin | 'unknown';
  computed: string;
  stylesheetHost?: string;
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
  renderer?: string;
  part?: string;
  unreadable: number;
  unreadableHosts?: string[];
  uncertain?: boolean;
  unsupported: boolean;
  // declaration: the reported rule is the proven winner. default: no author
  // rule matched, so the value is a browser default, initial or inherited
  // value. uncertain: the computed value is measured, the owner is not proven.
  evidence: 'declaration' | 'default' | 'uncertain';
  reason?: 'unreadable-stylesheet' | 'unsupported-condition' | 'logical-property' | 'shorthand-variable' | 'custom-property';
};

type Query = {region: string; selectors: string[]; index: number; styles: string[]; depth: number};

// Runs entirely in the page. Never return file URLs, arbitrary attributes,
// full rule text, arbitrary custom property content or the raw Blocks inspection.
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
  // Read only the matched block's own marker. A nested override can
  // share its parent's data without using the same renderer.
  const target = node.closest('[data-aimee-block-id][data-aimee-block-type]');
  const marker = blockId && blockType && target?.getAttribute('data-aimee-block-id') === blockId
    && target.getAttribute('data-aimee-block-type') === blockType
    ? target.getAttribute('data-aimee-renderer') : null;
  const version = marker && marker.length <= 100
    ? /^blocks@((?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2})(?:-([a-zA-Z0-9.-]+))?$/.exec(marker)
    : null;
  const renderer = version && !version[2]?.split('.').some(part => !part || /^0\d+$/.test(part))
    ? version[0] : undefined;
  const catalog = blockType && Object.hasOwn(api.parts, blockType) ? api.parts[blockType] : {};
  const part = Array.from(node.classList).map(name => Object.hasOwn(catalog,name) ? catalog[name] : undefined).find(Boolean);
  const ownership = {
    blocks:blocks.length, section:!!sectionId, entry:!!entryId,
    ...(entryId && {entryId}), ...(sectionId && {sectionId}),
    ...(blockId && {blockId}), ...(blockType && {blockType}), ...(part && {part}),
    ...(renderer && {renderer}),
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
  // Blocks ranks physical and logical names independently. Include both
  // axes so the writing mode can identify a competing size constraint.
  for (const prefix of ['min-', 'max-']) {
    if (properties.includes(prefix + 'width') || properties.includes(prefix + 'height')) {
      properties.push(prefix + 'inline-size', prefix + 'block-size');
    }
  }
  // A logical border longhand is a separate CSSOM name for the same side.
  const physicalBorder = /^border-(?:(?:top|right|bottom|left)-(?:width|style|color)|(?:top|bottom)-(?:left|right)-radius)$/;
  for (const property of [...properties]) {
    if (physicalBorder.test(property)) properties.push(logicalAlias(node, property)!);
  }
  const results = new Map<Element, Inspector.StyleExplanations>();
  const inspect = (el: Element) => {
    if (!results.has(el)) {
      // Blocks reads cssRules directly. Expose the detached rules at their
      // original cascade positions only for this synchronous call. Never
      // insert a stylesheet into the live document or change its rendering.
      try {
        for (const [sheet, rules] of api.sheets) {
          Object.defineProperty(sheet, 'cssRules', {value:rules, configurable:true});
        }
        results.set(el, api.explainStyles(el, {properties}));
      } finally {
        for (const sheet of api.sheets.keys()) Reflect.deleteProperty(sheet, 'cssRules');
      }
    }
    return results.get(el)!;
  };

  // Blocks checks @media, but not media on sheets or imports. It can pick
  // an inactive declaration, or miss a matching container or scope rule.
  type Conditional = {selector: string; style: CSSStyleDeclaration; scope?: CSSScopeRule};
  const conditional: Conditional[] = [];
  const walk = (rules: CSSRuleList, uncertain = false, parent = '', scope?: CSSScopeRule) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSMediaRule && !matchMedia(rule.conditionText).matches) continue;
      if (rule instanceof CSSSupportsRule && !CSS.supports(rule.conditionText)) continue;
      if (rule instanceof CSSImportRule && rule.styleSheet) {
        sheetRules(rule.styleSheet, uncertain || (!!rule.media.length && !matchMedia(rule.media.mediaText).matches));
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
  // Count active sheets here, including imports. Blocks also lists disabled
  // media, and returning its URLs would disclose paths and query strings.
  const unreadableHosts: string[] = [];
  const possibleRules = {any:false, kitFamily:false};
  function sheetRules(sheet: CSSStyleSheet, inactive = false) {
    if (sheet.disabled) return;
    inactive ||= !!sheet.media.length && !matchMedia(sheet.media.mediaText).matches;
    let rules: CSSRuleList;
    try { rules = api.sheets.get(sheet) ?? sheet.cssRules; } catch {
      if (inactive) return;
      const url = sheet.href && URL.canParse(sheet.href) ? new URL(sheet.href) : undefined;
      unreadableHosts.push(url?.hostname || 'unknown');
      // A font kit can assign a family to a class. Its tracking import
      // cannot declare element styles. Do not trust lookalike hosts.
      if (url?.origin === 'https://use.typekit.net' && /^\/[\w-]+\.css$/.test(url.pathname)) possibleRules.kitFamily = true;
      else if (url?.origin !== 'https://p.typekit.net' || url.pathname !== '/p.css') possibleRules.any = true;
      return;
    }
    walk(rules, inactive);
  }
  for (const sheet of [...Array.from(document.styleSheets), ...document.adoptedStyleSheets]) sheetRules(sheet);

  // Font-face descriptors do not style elements. A kit's .tk-* family
  // rule can compete only along the inheritance path to the readable rule.
  const usesKitClass = (node: Element, source: Element) => {
    for (let current: Element | null = node; current; current = current.parentElement) {
      if (Array.from(current.classList).some(name => name.startsWith('tk-'))) return true;
      if (current === source) break;
    }
    return false;
  };

  // A conditional logical longhand can override the physical measurement
  // even though CSSOM lists it under a different name.
  function logicalAlias(el: Element, property: string) {
    const inset = ['top','left','bottom','right'].includes(property);
    const size = /^((?:min-|max-)?)(width|height)$/.exec(property);
    const corner = /^border-(top|bottom)-(left|right)-radius$/.exec(property);
    const border = /^border-(top|right|bottom|left)-(width|style|color)$/.exec(property);
    if (!inset && !size && !corner && !border && !/^(?:padding-|margin-|overflow-[xy]$)/.test(property)) return;
    const {writingMode, direction} = getComputedStyle(el);
    const horizontal = writingMode === 'horizontal-tb';
    const logical = (side: string) => {
      const inline = (side === 'left' || side === 'right') === horizontal;
      const forward = inline ? (direction === 'ltr') !== (writingMode === 'sideways-lr') : !writingMode.endsWith('-rl');
      return {inline, start:(side === 'top' || side === 'left') === forward};
    };
    if (corner) {
      const [a, b] = [logical(corner[1]), logical(corner[2])];
      const [block, inline] = a.inline ? [b, a] : [a, b];
      return 'border-' + (block.start ? 'start' : 'end') + '-' + (inline.start ? 'start' : 'end') + '-radius';
    }
    if (border) {
      const {inline, start} = logical(border[1]);
      return 'border-' + (inline ? 'inline-' : 'block-') + (start ? 'start' : 'end') + '-' + border[2];
    }
    if (size) {
      return size[1] + ((size[2] === 'width') === horizontal ? 'inline-size' : 'block-size');
    }
    if (property.startsWith('overflow-')) {
      return (property === 'overflow-x') === horizontal ? 'overflow-inline' : 'overflow-block';
    }
    const [family, side] = inset ? ['inset',property] : property.split('-');
    const inline = (side === 'left' || side === 'right') === horizontal;
    const forward = inline ? (direction === 'ltr') !== (writingMode === 'sideways-lr') : !writingMode.endsWith('-rl');
    const start = (side === 'top' || side === 'left') === forward;
    return family + (inline ? '-inline-' : '-block-') + (start ? 'start' : 'end');
  }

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
    // Custom properties can contain arbitrary text, including secrets.
    // Only expose bounded CSS dimensions, numbers and hex colors.
    if (property.startsWith('--')) {
      const token = value.trim();
      return token.length <= 80 && /^(?:#[\da-f]{3,8}|-?(?:\d+|\d*\.\d+)(?:px|r?em|%|v[wh]|ch|cm|mm|in|pt|s|ms|deg)?)$/i.test(token)
        ? token : 'withheld';
    }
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
    if (!computed && property.startsWith('--')) continue;
    const {properties:own} = inspect(el);
    let winner = own.find(item => item.property === property);
    let unsupported = competes(el, property, winner);
    let logicalCompetitor = false;
    if (/^(min|max)-(width|height)$/.test(property) || physicalBorder.test(property)) {
      const alias = logicalAlias(el, property);
      const logical = own.find(item => item.property === alias);
      if (logical && (!winner || logical.important || !winner.important)) unsupported = logicalCompetitor = true;
    }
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
    const inlineImportant = winner?.important && !winner.selector && el === target.node && !names.size;
    const uncertain = !inlineImportant && (possibleRules.any ||
      (possibleRules.kitFamily && property === 'font-family' && usesKitClass(target.node, el)));
    // A var() in a shorthand leaves its longhands empty in CSSOM until
    // computed. The rule still wins, but its value and token are unknown.
    const pending = !!winner && !unsupported && !winner.value;
    const reason: Owner['reason'] = logicalCompetitor ? 'logical-property' : unsupported ? 'unsupported-condition'
      : uncertain ? 'unreadable-stylesheet' : pending ? 'shorthand-variable'
      // Blocks does not rank custom property declarations.
      : !winner && property.startsWith('--') ? 'custom-property' : undefined;
    const owner: Owner = {
      ...ownership, computed:safeValue(property, computed), origin:'unknown', unreadable:unreadableHosts.length, unsupported,
      ...(unreadableHosts.length && {unreadableHosts}), ...(uncertain && {uncertain}),
      evidence:reason ? 'uncertain' : winner ? 'declaration' : 'default', ...(reason && {reason}),
    };
    if (winner && !unsupported) {
      owner.origin = winner.origin;
      if (winner.file && Array.from(api.sheets.keys()).some(sheet => sheet.href === winner.file)) {
        owner.origin = 'store_stylesheet';
        owner.stylesheetHost = new URL(winner.file).hostname;
      }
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
