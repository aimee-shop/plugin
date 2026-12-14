/// <reference lib="dom" />
import { createHmac, randomBytes } from 'node:crypto';
import type { Page, JSHandle } from 'playwright-core';
import { explainInPage, inspectionBundle, type Probe } from './attribution.ts';
export type { Owner } from './attribution.ts';

export const loginFields = 'input[type=password],input[autocomplete~="one-time-code"],input[autocomplete~="current-password"]';
export const controls = 'a,button,[role=button],[role=link],[role=menuitem],[role=searchbox],input[type=search]';
// Keep the disclosure ordinals used by capture and intentional pairs stable.
const visuals = ':is(main,header,footer,aside,section,article,nav,div,ul,ol,li,figure,figcaption,' +
  'h1,h2,h3,h4,h5,h6,[role=heading],p,span,strong,em,small,blockquote,pre,img,picture,svg,' +
  'form,fieldset,legend,label,input,select,textarea,[role=grid],[role=img],[role=textbox])' +
  ':not(input[type=hidden],' + controls + ')';
const selectors = [controls, visuals];
const fields = [
  'font-size', 'font-weight', 'font-family', 'line-height', 'letter-spacing',
  'padding-left', 'padding-right', 'padding-top', 'padding-bottom',
  'margin-left', 'margin-right', 'margin-top', 'margin-bottom', 'column-gap', 'row-gap',
  'font-style', 'text-transform', 'text-align', 'white-space', 'overflow-wrap',
  'color', 'background-color', 'display', 'visibility', 'opacity', 'overflow-x', 'overflow-y',
  'position', 'grid-template-columns', 'grid-template-rows', 'column-count', 'flex-direction',
  'flex-wrap', 'align-items', 'align-self', 'justify-content', 'justify-items', 'object-fit', 'aspect-ratio',
];
const sides = ['top', 'right', 'bottom', 'left'];
const corners = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
// Computed border longhands on four sides and four corners. Every sampled
// node carries them, so compare and inspect read the same measurement.
export const borderFields = [
  ...['width', 'style', 'color'].flatMap(part => sides.map(side => 'border-' + side + '-' + part)),
  ...corners.map(corner => 'border-' + corner + '-radius'),
];
fields.push(...borderFields);
// Shorthand requests expand to the longhands the browser computes.
const borderShorthands: Record<string, string[]> = {
  'border': borderFields.filter(name => !name.endsWith('-radius')),
  'border-width': borderFields.filter(name => name.endsWith('-width')),
  'border-style': borderFields.filter(name => name.endsWith('-style')),
  'border-color': borderFields.filter(name => name.endsWith('-color')),
  'border-radius': borderFields.filter(name => name.endsWith('-radius')),
  ...Object.fromEntries(sides.map(side => ['border-' + side, ['width', 'style', 'color'].map(part => 'border-' + side + '-' + part)])),
};
export function expandProperty(name: string) {
  return Object.hasOwn(borderShorthands, name) ? borderShorthands[name] : [name];
}
export const isBorderField = (name: string) => borderFields.includes(name);
// Measured on every sampled node, so an absent value is a gap, not a change.
export const isComputedField = (name: string) => fields.includes(name);
export type Value = string | number | boolean;
const layoutFields = ['position','top','left','right','bottom','width','height',
  'margin-top','margin-left','padding-top','padding-left','row-gap','column-gap'];
export type LayoutBox = {
  ordinal?: number;
  offset: {x: number; y: number};
  size: {width: number; height: number};
  styles: Record<string,string>;
  previousStyle: boolean;
  // Index in the sample's private layout array. Zero is always the region.
  parent?: number;
  containingBlock?: number;
};
export type NodeSample = {
  offset: {x: number; y: number};
  ordinal: number;
  role: string;
  control: boolean;
  content: boolean;
  directText: boolean;
  textOwner?: number;
  blockText?: string;
  label: string;
  values: Record<string, Value>;
};
export type Sample = {
  width: number;
  nodes: NodeSample[];
  boxes: LayoutBox[];
  truncated: boolean;
  subregions: number;
  omitted: number;
  skipped: string;
  missing: string[];
};

// Only the installed build enters the page. Keep its namespace in a disposable handle.
export function inspector(page: Page) {
  return page.evaluateHandle<Probe>(inspectionBundle);
}

const normalizeText = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}+]+/gu, ' ').trim();
const salt = randomBytes(32);
const fingerprint = (value: string) => createHmac('sha256', salt).update(value).digest('hex');

export async function measure(page: Page, region: string, probe?: JSHandle<Probe>, trigger?: number, extraBatches = 0): Promise<Sample> {
  const result = await page.evaluate(async ({ region, selectors, loginFields, fields, layoutFields, probe, trigger, extraBatches }) => {
    const roots = document.querySelectorAll<HTMLElement>(region);
    if (roots.length !== 1) throw new Error('Expected one region');
    const root = roots[0];
    const lists = selectors.map(selector => root.querySelectorAll<HTMLElement>(selector));
    const roleOf = (el: HTMLElement) => {
      if (el === root) return 'region';
      const role = el.getAttribute('role');
      if (role && ['link','button','menuitem','searchbox','heading','grid','textbox'].includes(role)) return role;
      if (el.matches('h1,h2,h3,h4,h5,h6')) return 'heading';
      if (el.matches('img,svg,[role=img]')) return 'image';
      if (el.matches('input[type=search]')) return 'searchbox';
      if (el.matches('a')) return 'link';
      if (el.matches('p')) return 'paragraph';
      if (el.matches('div')) return 'container';
      return el.localName;
    };
    // Ordinals address the original selectors, even when sampling skips siblings.
    const count = lists[0].length + lists[1].length;
    const truncated = count > 24;
    const candidate = (i: number) => i === 0 ? root : i <= lists[0].length
      ? lists[0][i - 1] : lists[1][i - lists[0].length - 1];
    const ordinals = [0];
    const groups = new Map<string, number[]>();
    for (let i = 1; i <= count; i++) {
      // Capture interacts by the original control ordinal. Reserve its evidence
      // at rest and after interaction, even in a large group of disclosures.
      if (i === trigger && i <= lists[0].length && i <= 24) {
        ordinals.push(i);
        continue;
      }
      const el = candidate(i);
      const role = el.matches('button[aria-controls][aria-expanded]') ? 'disclosure' : roleOf(el);
      const group = groups.get(role) ?? [];
      if (group.length < 24) group.push(i);
      groups.set(role, group);
    }
    // Take one of each kind before filling spare slots with repeated roles.
    for (let round = 0; ordinals.length < Math.min(25, count + 1); round++) {
      for (const group of groups.values()) {
        if (group[round] !== undefined) ordinals.push(group[round]);
        if (ordinals.length === 25) break;
      }
    }
    // Share additional batches across structural groups. A long list should
    // not consume the budget before a later form or sibling group gets a turn.
    const selected = new Set(ordinals);
    const subregions = new Map<Element, number[]>();
    if (truncated && extraBatches) {
      for (let i = 1; i <= count; i++) {
        if (selected.has(i)) continue;
        const el = candidate(i);
        const parent = el.parentElement!;
        const group = parent.closest('nav,form,fieldset,ul,ol,section,article,[role=navigation],[role=group]');
        const key = group && root.contains(group) && group !== root ? group : parent;
        if (!subregions.has(key)) subregions.set(key, []);
        subregions.get(key)!.push(i);
      }
      const limit = Math.min(count + 1, 25 * (1 + extraBatches));
      for (let round = 0; ordinals.length < limit; round++) {
        for (const group of subregions.values()) {
          if (group[round] === undefined) continue;
          ordinals.push(group[round]);
          selected.add(group[round]);
          if (ordinals.length === limit) break;
        }
      }
    }
    const omitted = count + 1 - ordinals.length;
    const ranges: string[] = [];
    for (let i = 1; omitted && i <= count; i++) {
      if (selected.has(i)) continue;
      if (ranges.length === 4) {
        ranges.push('...');
        break;
      }
      const start = i;
      while (i < count && !selected.has(i + 1)) i++;
      ranges.push(start === i ? String(i) : start + '-' + i);
    }
    ordinals.sort((a,b) => a-b);
    const items = ordinals.map(candidate);
    const missing: string[] = [];
    // Force font selection before waiting. A late font swap or wrap can
    // change a fixed-size button without changing its bounding rectangle.
    const layout = () => items.map(el => {
      const { x, y, width, height } = el.getBoundingClientRect();
      const css = getComputedStyle(el);
      return [x, y, width, height, el.scrollWidth, el.scrollHeight, css.fontFamily,
        css.fontSize, css.fontWeight, css.lineHeight, css.letterSpacing].join(',');
    }).join('|');
    let last = layout();
    const settled = await new Promise<boolean>(resolve => {
      let frame = 0, stable = 0, expired = false, since = 0;
      const timer = setTimeout(() => { expired = true; cancelAnimationFrame(frame); resolve(false); }, 2000);
      const check = () => {
        const next = layout();
        if (next === last && document.fonts.status === 'loaded') stable++;
        else { stable = 0; since = performance.now(); }
        last = next;
        if (stable >= 3 && performance.now() - since >= 120) { clearTimeout(timer); resolve(true); }
        else frame = requestAnimationFrame(check);
      };
      document.fonts.ready.then(() => {
        since = performance.now();
        if (!expired) frame = requestAnimationFrame(check);
      });
    });
    if (!settled) missing.push('fonts/layout timeout');
    // A sign-in panel may mount while fonts or layout are settling. Do
    // this in the same browser turn as sampling, before any text or styles.
    const excluded = new Set<Element>();
    for (const field of document.querySelectorAll(loginFields)) {
      const panel = field.closest('dialog,[role=dialog]') ?? field.closest('form') ?? field;
      if (panel.contains(root)) throw new Error('Login region');
      if (!root.contains(panel)) continue;
      if (field.checkVisibility({opacityProperty:true, visibilityProperty:true})) throw new Error('Login gate');
      excluded.add(panel);
    }
    // Keep original ordinals so a style lookup still points to the same
    // public element even when a closed dialog precedes it.
    if (excluded.size) {
      for (let i = items.length - 1; i > 0; i--) {
        if (![...excluded].some(panel => panel.contains(items[i]))) continue;
        items.splice(i, 1);
        ordinals.splice(i, 1);
      }
    }
    if (probe && !excluded.size && probe.snapshotStyles(root, {depth: 3}).truncated) missing.push('Blocks snapshot truncated');
    const bounds = root.getBoundingClientRect();
    // Keep only visibility evidence. Raw clip paths can contain private URLs.
    type Clip = 'none' | 'partial' | 'full' | 'unknown';
    const clipBox = (css: CSSStyleDeclaration, rect: DOMRect, legacy: boolean): Clip => {
      const value = legacy ? css.clip : css.clipPath;
      if (legacy ? value === 'auto' || !['absolute','fixed'].includes(css.position) : value === 'none') return 'none';
      const radial = /^(?:circle|ellipse)\(([^)]+)\)$/.exec(value);
      if (radial && radial[1].split(' at ')[0].split(' ').some(radius => /^0(px|%)$/.test(radius))) return 'full';
      const match = legacy ? /^rect\(([^()]+)\)$/.exec(value) : /^inset\(([^()]+)\)$/.exec(value);
      if (!match || css.transform !== 'none') return 'unknown';
      const [a,b = a,c = a,d = b] = match[1].split(/,?\s+/);
      const distance = (token: string, size: number, fallback = 0) => {
        if (token === 'auto') return fallback;
        if (token.endsWith('%')) return parseFloat(token) * size / 100;
        return token.endsWith('px') ? parseFloat(token) : NaN;
      };
      const {width,height} = rect;
      const top = distance(a,height), left = distance(d,width);
      const right = legacy ? distance(b,width,width) : width - distance(b,width);
      const bottom = legacy ? distance(c,height,height) : height - distance(c,height);
      if (![left,top,right,bottom].every(Number.isFinite) || / round /.test(value)) return 'unknown';
      if (right <= left || bottom <= top) return 'full';
      const outsideX = right <= 0 || left >= width;
      const outsideY = bottom <= 0 || top >= height;
      if (outsideX || outsideY) {
        // Overflow can still paint inside a clip beyond the border box.
        if ((outsideX && css.overflowX !== 'visible') || (outsideY && css.overflowY !== 'visible')) return 'full';
        return 'unknown';
      }
      if (left <= 0 && top <= 0 && right >= width && bottom >= height) return 'none';
      return 'partial';
    };
    const clipping = (el: Element): Clip => {
      probe?.clips.delete(el);
      let result: Clip = 'none';
      for (let node: Element | null = el; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.clipPath === 'none' && style.clip === 'auto') continue;
        const rect = node.getBoundingClientRect();
        for (const legacy of [false,true]) {
          const clip = clipBox(style,rect,legacy);
          if (clip === 'full') {
            probe?.clips.set(el, {node, property:legacy ? 'clip' : 'clip-path'});
            return clip;
          }
          if (clip === 'none') continue;
          // A partial ancestor clip need not intersect this descendant.
          result = node === el && result === 'none' ? clip : 'unknown';
        }
      }
      if (result === 'unknown') missing.push('clip visibility');
      return result;
    };
    const wrapped = (el: Element) => {
      // Ignore block rows and element boxes. Text fragments sharing a line
      // overlap vertically even when their font sizes and tops differ.
      const rows = Array.from(el.children).some(child => !['inline','inline-block','none'].includes(getComputedStyle(child).display));
      if (rows && !el.matches(selectors[0])) return false;
      const walker = document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      let top = -Infinity, bottom = Infinity, shortest = Infinity;
      for (let text = walker.nextNode(); text; text = walker.nextNode()) {
        if (!text.textContent?.trim()) continue;
        // Flex and grid blockify their label spans. Count lines within
        // each label, without counting separate stacked labels as a wrap.
        if (rows && el.childElementCount > 1) { top = -Infinity; bottom = shortest = Infinity; }
        range.selectNodeContents(text);
        for (const r of Array.from(range.getClientRects())) {
          if (!r.width || !r.height) continue;
          top = Math.max(top,r.top);
          bottom = Math.min(bottom,r.bottom);
          // Require half the shorter fragment to overlap. Tight lines can share glyph edges.
          shortest = Math.min(shortest,r.height);
          if (bottom - top < shortest / 2) return true;
        }
      }
      return false;
    };
    // Compare the positioning area of a single background with the content
    // box of an image. Neither is a measurement of the cropped bitmap.
    // Never retain the CSS image value, which can contain a private URL.
    const imageArea = (el: HTMLElement, css: CSSStyleDeclaration, rect: DOMRect,
      values: Record<string, Value>, kind: 'background' | 'object', ordinal: number) => {
      const background = kind === 'background';
      const origin = background ? css.backgroundOrigin : 'content-box';
      const unsupported = () => missing.push('unsupported ' + kind + ' area #' + ordinal);
      // Browsers differ on whether computed size and position lists repeat
      // per image layer, so count the layers from the image list itself.
      let depth = 0, layers = 1;
      if (background) for (const c of css.backgroundImage) {
        if (c === '(') depth++;
        else if (c === ')') depth--;
        else if (c === ',' && depth === 0) layers++;
      }
      if (background && (layers > 1 || !['content-box','padding-box','border-box'].includes(origin) ||
          css.backgroundAttachment !== 'scroll' || css.backgroundSize.includes(',') ||
          css.backgroundPosition.includes(','))) return unsupported();
      if (el.getClientRects().length !== 1) return unsupported();
      for (let node: Element | null = el; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.transform !== 'none' || style.scale !== 'none' || style.rotate !== 'none' ||
            Number(style.zoom) !== 1) return unsupported();
      }
      const inset = (edge: string) => (origin === 'border-box' ? 0 : parseFloat(css.getPropertyValue('border-' + edge + '-width'))) +
        (origin === 'content-box' ? parseFloat(css.getPropertyValue('padding-' + edge)) : 0);
      const left = inset('left'), top = inset('top');
      const width = rect.width - left - inset('right'), height = rect.height - top - inset('bottom');
      if (!(width >= 0 && height >= 0)) return unsupported();
      values[kind + '-x'] = Math.round(rect.left - bounds.left + left);
      values[kind + '-y'] = Math.round(rect.top - bounds.top + top);
      values[kind + '-width'] = Math.round(width);
      values[kind + '-height'] = Math.round(height);
      if (background) {
        values['background-origin'] = origin;
        values['background-size'] = css.backgroundSize;
        values['background-position'] = css.backgroundPosition;
      } else values['object-position'] = css.objectPosition;
    };
    // Share layout evidence across paths. Keep at most eight otherwise
    // unsampled wrappers, without assigning them public sample ordinals.
    const elements = [...items];
    const indices = new Map<Element,number>(items.map((el,i) => [el,i]));
    for (const el of elements) {
      if (el === root || elements.length >= items.length + 8) continue;
      const parent = el.parentElement;
      if (parent && root.contains(parent) && !indices.has(parent)) {
        indices.set(parent,elements.length);
        elements.push(parent);
      }
    }
    const boxes = elements.map((el,i) => {
      const rect = el.getBoundingClientRect();
      const css = getComputedStyle(el);
      // Only retain resolved lengths and positioning modes. Unresolved
      // functions can contain author-provided identifiers.
      const styles: Record<string,string> = {};
      for (const key of layoutFields) {
        const value = css.getPropertyValue(key);
        if (/^(?:-?[\d.]+px|absolute|relative|fixed|sticky|static|auto|normal)$/.test(value)) styles[key] = value;
      }
      return {
        ordinal:ordinals[i], styles, size:{width:Math.round(rect.width),height:Math.round(rect.height)},
        offset:{x:Math.round(rect.left - bounds.left), y:Math.round(rect.top - bounds.top)},
        previousStyle:el !== root && el.previousElementSibling?.localName === 'style',
        parent:el === root ? undefined : indices.get(el.parentElement!),
        containingBlock:indices.get(el.offsetParent!),
      };
    });
    const nodes = items.map((el, index) => {
      const role = roleOf(el);
      const ordinal = ordinals[index];
      const control = ordinal > 0 && ordinal <= lists[0].length;
      const rect = el.getBoundingClientRect();
      const css = getComputedStyle(el);
      const clip = clipping(el);
      const visible = clip !== 'full' && !!(rect.width && rect.height &&
        el.checkVisibility({opacityProperty:true, visibilityProperty:true}));
      const values: Record<string, string | number | boolean> = {
        visible, x: Math.round(rect.left), y: Math.round(rect.top), width: Math.round(rect.width),
        height: Math.round(rect.height), available: Math.round((index ? bounds.right : innerWidth) - rect.right),
        clipping: clip, wrapped: visible && wrapped(el),
        overflow: visible && (rect.left < 0 || rect.right > innerWidth || el.scrollWidth > el.clientWidth + 1 ||
          el.scrollHeight > el.clientHeight + 1 ||
          (index > 0 && (rect.left < bounds.left - 1 || rect.right > bounds.right + 1))),
        collision: false,
      };
      if (el.matches('img,svg,[role=img]') && rect.height) {
        values['rendered-ratio'] = Math.round(1000 * rect.width / rect.height) / 1000;
      }
      if (visible && css.backgroundImage !== 'none') imageArea(el,css,rect,values,'background',ordinal);
      if (visible && el instanceof HTMLImageElement) imageArea(el,css,rect,values,'object',ordinal);
      if (role === 'link') {
        const href = el.getAttribute('href')?.trim();
        values.link = el instanceof HTMLAnchorElement && !!href && href !== '#' && /^https?:$/.test(el.protocol);
        if (values.link) values.destination = (el as HTMLAnchorElement).pathname;
      }
      if (control || el.matches('input,select,textarea')) {
        values.focusable = el.tabIndex >= 0 && !el.matches(':disabled,[aria-disabled=true]') && !el.closest('[inert]');
        values.expanded = el.getAttribute('aria-expanded') === 'true';
        const panel = document.getElementById(el.getAttribute('aria-controls') ?? '');
        values.open = !!panel?.checkVisibility({opacityProperty:true, visibilityProperty:true}) && clipping(panel) !== 'full';
      }
      for (const field of fields) {
        const value = css.getPropertyValue(field);
        // Grid line names are author content. Keep only track measurements.
        values[field] = field.startsWith('grid-template-') ? value.replace(/\[[^\]]*\] */g,'').trim() : value;
      }
      // Match a text run once at its enclosing control or text block.
      // Inline fragments still paint their own text and need style checks.
      const directText = Array.from(el.childNodes).some(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      const textBlock = 'p,label,h1,h2,h3,h4,h5,h6,[role=heading]';
      const owner = el.parentElement?.closest<HTMLElement>(selectors[0] + ',' + textBlock);
      const hasLogin = excluded.size && [...excluded].some(panel => el.contains(panel));
      const text = directText || (!hasLogin && el.matches(textBlock) && !!el.textContent?.trim());
      const content = control || role === 'image' || el.matches('input,select,textarea') ||
        (text && (!owner || !root.contains(owner)));
      const label = index && !hasLogin ? (el.getAttribute('aria-label') || ((content || directText) && el.textContent) || '').slice(0, 80) : '';
      const textOwner = directText && !content && owner ? ordinals[items.indexOf(owner)] : undefined;
      // Match rendered copy independently of an aria label or a truncated
      // matching label, including when the text block is the region itself.
      const blockText = !hasLogin && el.matches(selectors[0] + ',' + textBlock) ? el.textContent ?? '' : undefined;
      // Subtract before rounding so fractional page translations cancel.
      const offset = boxes[index].offset;
      return { ordinal, offset, role, control, content, directText, textOwner, blockText, label, values };
    });
    for (let i = 1; i < items.length; i++) {
      if (!nodes[i].control || !nodes[i].values.visible) continue;
      const a = items[i].getBoundingClientRect();
      for (let j = i + 1; j < items.length; j++) {
        if (!nodes[j].control || !nodes[j].values.visible || items[i].contains(items[j]) || items[j].contains(items[i])) continue;
        const b = items[j].getBoundingClientRect();
        if (Math.min(a.right,b.right) - Math.max(a.left,b.left) > 1 &&
            Math.min(a.bottom,b.bottom) - Math.max(a.top,b.top) > 1) {
          nodes[i].values.collision = nodes[j].values.collision = true;
        }
      }
    }
    return { width: innerWidth, nodes, boxes, truncated:omitted > 0, missing, subregions:Math.min(subregions.size,extraBatches * 25),
      omitted, skipped:ranges.join(',') };
  }, {region, selectors, loginFields, fields, layoutFields, probe, trigger, extraBatches});
  for (const node of result.nodes) {
    if (node.blockText !== undefined) node.blockText = fingerprint(normalizeText(node.blockText));
    node.label = fingerprint(normalizeText(node.label));
    for (const key of ['destination', 'font-family']) {
      if (typeof node.values[key] === 'string') node.values[key] = fingerprint(String(node.values[key]));
    }
  }
  return result;
}

export async function explain(probe: JSHandle<Probe>, region: string, index: number, properties: string[], depth = 0) {
  const styles = properties.filter(name => fields.includes(name) || layoutFields.includes(name) || name.startsWith('--') ||
    ['min-width','max-width','min-height','max-height'].includes(name) ||
    ['clip','clip-path','clipping','visible','background-origin','background-size','background-position','object-position'].includes(name));
  if (!styles.length) return {};
  return probe.evaluate(explainInPage, {region, selectors, index, styles, depth});
}
