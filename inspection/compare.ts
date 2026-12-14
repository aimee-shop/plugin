import { expandProperty, explain, inspector, isBorderField, isComputedField, type NodeSample, type Owner, type Sample, type Value } from './measure.ts';
import { sharesSource, traceShift, type Trace } from './layout.ts';

export type Intent = {
  targetOnly?: number[];
  // Pairs of reference and target ordinals for deliberately different copy.
  renamed?: [number, number][];
};
type Evidence = { element: string; property: string; from?: Value; to?: Value; owner?: Owner; trace?: Trace };
// match and different compare two measured values. unchecked means a side
// has no verified value, so the property is neither a match nor a change.
export type Check = 'match' | 'different' | 'unchecked';
export type Unchecked = 'element-unmatched' | 'element-hidden' | 'property-unavailable' | 'width-unavailable' | 'layout-unstable';
type Detail = Evidence & {status?: Check; reason?: Unchecked; longhands?: Record<string, Detail>};
export type Comparison = {
  matched: number;
  subregions: number;
  extra: string[];
  changes: Evidence[];
  missing: string[];
  lead?: Evidence;
  pairs: Map<string, [NodeSample | undefined, NodeSample | undefined]>;
};

function reported(property: string, value?: Value) {
  return value !== undefined && ['font-family', 'destination'].includes(property) ? 'withheld' : value;
}

// Sample-level gaps that leave every value at this width unverified.
const sampleGaps: [string, Unchecked][] = [['viewport mismatch','width-unavailable'],
  ['requested width unavailable','width-unavailable'],['fonts/layout timeout','layout-unstable']];

function check(result: Comparison, pair: [NodeSample | undefined, NodeSample | undefined] | undefined, property: string) {
  const [a, b] = pair ?? [];
  if (!a || !b) return {status:'unchecked', reason:'element-unmatched'} as const;
  // A hidden element still has computed borders, but none are painted.
  if (isBorderField(property) && !(a.values.visible && b.values.visible)) return {status:'unchecked', reason:'element-hidden'} as const;
  const gap = sampleGaps.find(([text]) => result.missing.includes(text));
  if (gap) return {status:'unchecked', reason:gap[1]} as const;
  if (!Object.hasOwn(a.values, property) || !Object.hasOwn(b.values, property)) {
    // Optional values such as a link destination can legitimately disappear.
    return isComputedField(property) ? {status:'unchecked', reason:'property-unavailable'} as const : {status:'different'} as const;
  }
  return {status:a.values[property] === b.values[property] ? 'match' : 'different'} as const;
}

export function detail(result: Comparison, element: string, property: string): Detail | undefined {
  const longhands = expandProperty(property);
  if (longhands.length > 1) {
    const sides = Object.fromEntries(longhands.flatMap(name => {
      const side = detail(result, element, name);
      return side ? [[name, side]] : [];
    }));
    if (!Object.keys(sides).length) return;
    const states = Object.values(sides).map(side => side.status);
    const status: Check = states.length < longhands.length || states.includes('unchecked') ? 'unchecked'
      : states.includes('different') ? 'different' : 'match';
    const reason = status === 'unchecked'
      ? Object.values(sides).find(side => side.reason)?.reason ?? 'property-unavailable' : undefined;
    return {element, property, status, ...(reason && {reason}), longhands:sides};
  }
  const pair = result.pairs.get(element);
  const change = result.changes.find(c => c.element === element && c.property === property);
  if (change) return {...structuredClone(change), ...(pair && check(result, pair, property))};
  if (!pair || !pair.some(n => n && Object.hasOwn(n.values, property))) return;
  return {element, property, from: reported(property, pair[0]?.values[property]), to: reported(property, pair[1]?.values[property]),
    ...check(result, pair, property)};
}

// Keep cached page samples intact. Compare and detail child coordinates in
// the same frame, even when a page shift cancels a real internal offset.
function relative(node: NodeSample): NodeSample {
  return {...node,values:{...node.values,...node.offset}};
}

export async function compareSample(
  reference: Sample, target: Sample, region: string, intent: Intent, probe?: Awaited<ReturnType<typeof inspector>>,
): Promise<Comparison> {
  const changes: Evidence[] = [];
  const pairs: Comparison['pairs'] = new Map();
  const extra: string[] = [];
  const missing: string[] = [];
  for (const [side, sample] of [['reference',reference],['target',target]] as const) {
    if (sample.truncated) missing.push((sample.subregions ? 'budget' : '25-node limit') +
      ' ' + side + ' ' + sample.omitted + ' skipped (#' + sample.skipped + ')');
  }
  missing.push(...reference.missing,...target.missing);
  if (reference.width !== target.width) missing.push('viewport mismatch');

  const left = new Map(reference.nodes.map(node => [node.ordinal,node]));
  const right = new Map(target.nodes.map(node => [node.ordinal,node]));
  const used = new Set(intent.targetOnly);
  const matches = new Map<number, number>();
  const ambiguous = new Set<number>();
  const same = (a: NodeSample, b: NodeSample) => a.role === b.role &&
    (a.ordinal === 0 || (a.content === b.content && a.label === b.label));
  for (const [i,j] of intent.renamed ?? []) {
    if (!left.has(i) || left.get(i)?.role !== right.get(j)?.role || used.has(j)) {
      missing.push('invalid intentional pair');
      continue;
    }
    matches.set(i,j);
    used.add(j);
  }
  // Reserve exact matches before considering a positional match with different text.
  reference.nodes.forEach(node => {
    const i = node.ordinal;
    if (matches.has(i) || ambiguous.has(i)) return;
    const group = reference.nodes.flatMap(other => !matches.has(other.ordinal) && same(node,other) ? [other.ordinal] : []);
    const candidates = target.nodes.flatMap(other => !used.has(other.ordinal) && same(node,other) ? [other.ordinal] : []);
    // Pair equal-sized groups in document order. Duplicate controls still
    // need confirmation, but their positional style differences are useful.
    const repeated = group.length > 1 || candidates.length > 1;
    if (repeated && (node.control || (node.content && group.length !== candidates.length))) {
      for (const k of group) ambiguous.add(k);
    }
    if (group.length !== candidates.length && !node.content) return;
    group.slice(0,candidates.length).forEach((k,offset) => {
      matches.set(k,candidates[offset]);
      used.add(candidates[offset]);
    });
  });
  // The same text may move between a heading, paragraph and generic
  // element. Only use unique text anchors after reserving same-role pairs.
  const textNodes = (nodes: NodeSample[], reserved: Set<number>) => nodes.filter(n =>
    n.content && !n.control && n.role !== 'image' && n.ordinal && !reserved.has(n.ordinal) &&
    !['input','textarea','select'].includes(n.role));
  const unmatched = textNodes(reference.nodes, new Set(matches.keys()));
  const available = textNodes(target.nodes, used);
  for (const node of unmatched) {
    const candidates = available.filter(other => node.label === other.label);
    if (candidates.length !== 1 || unmatched.filter(other => node.label === other.label).length !== 1) continue;
    matches.set(node.ordinal,candidates[0].ordinal);
    used.add(candidates[0].ordinal);
  }
  async function comparePair(element: string, node: NodeSample, other: NodeSample, fragment: boolean) {
    node = relative(node);
    other = relative(other);
    pairs.set(element,[node,other]);
    const properties = Object.keys({...node.values,...other.values}).filter(key => {
      if (fragment && !/^(visible|color|font-|letter-spacing|line-height|text-transform|opacity)/.test(key)) return false;
      if (node.values[key] === other.values[key]) return false;
      if (!node.values.visible && !other.values.visible && !['link','destination'].includes(key)) return false;
      if (node.label !== other.label && ['width','available'].includes(key)) return false;
      // A side without a border paints neither its style nor its color.
      const side = /^border-(top|right|bottom|left)-(?:style|color)$/.exec(key)?.[1];
      if (side && [node,other].every(n => n.values['border-' + side + '-width'] === '0px')) return false;
      return true;
    });
    const owners: Record<string,Owner> = probe ? await explain(probe,region,other.ordinal,properties) : {};
    for (const property of properties) {
      const owner = owners[property];
      if (owner?.unsupported) missing.push('unsupported CSS condition');
      changes.push({element, property, from:reported(property,node.values[property]),
        to:reported(property,other.values[property]), owner});
    }
  }

  // A new inline wrapper may repeat text already present on the opposite
  // side. Compare its paint against the matching text block, not its box.
  const inlinePeers = new Map<NodeSample,NodeSample>();
  for (const [i,j] of matches) {
    const a = left.get(i)!;
    const b = right.get(j)!;
    const sameText = a.blockText !== undefined && b.blockText !== undefined
      ? a.blockText === b.blockText : a.label === b.label;
    if (!sameText) continue;
    inlinePeers.set(a,b);
    inlinePeers.set(b,a);
  }
  for (const [i,node] of left) {
    const element = node.role + i;
    if (ambiguous.has(i)) changes.push({element, property:'ambiguous'});
    const positional = right.get(i);
    if (!matches.has(i) && !ambiguous.has(i) && !used.has(i) &&
        positional?.role === node.role && positional.content === node.content) {
      matches.set(i,i);
      used.add(i);
    }
    const j = matches.get(i);
    const other = j === undefined ? undefined : right.get(j);
    if (!other) {
      pairs.set(element,[node,undefined]);
      const peer = node.textOwner === undefined ? undefined : inlinePeers.get(left.get(node.textOwner)!);
      if (peer) await comparePair(element,node,peer,true);
      else if ((node.content || node.directText) && node.values.visible && !target.truncated) {
        changes.push({element, property:'missing', from:true, to:false});
      }
      continue;
    }
    await comparePair(element,node,other,false);
  }
  for (const node of target.nodes) {
    const j = node.ordinal;
    const element = 'target-' + node.role + j;
    if (intent.targetOnly?.includes(j)) {
      extra.push(element);
      pairs.set(element,[undefined,node]);
      for (const property of ['overflow','collision','wrapped']) {
        if (node.values[property]) changes.push({element, property, to:true});
      }
    } else if (!used.has(j)) {
      const peer = node.textOwner === undefined ? undefined : inlinePeers.get(right.get(node.textOwner)!);
      if (peer) await comparePair(element,peer,node,true);
      else if ((node.content || node.directText) && node.values.visible && !reference.truncated) {
        pairs.set(element,[undefined,node]);
        changes.push({element, property:'extra', from:false, to:true});
      }
    }
  }
  const result: Comparison = {matched:matches.size - 1, subregions:reference.subregions + target.subregions, extra, changes, missing, pairs};
  // Trace one representative movement while this width's probe is alive.
  const movements = new Map<string,Evidence[]>();
  for (const change of changes) {
    if (!['x','y'].includes(change.property) || !visual(result,change)) continue;
    const key = change.property + (Number(change.to) - Number(change.from));
    if (!movements.has(key)) movements.set(key,[]);
    movements.get(key)!.push(change);
  }
  // Prefer movement along a resized axis, then painted content near
  // the region start. Control ordinals need not follow visual order.
  const candidates = [...movements.values()].flatMap(group => group.map(change => {
    const axis = change.property === 'x' ? 'x' : 'y';
    const size = axis === 'x' ? 'width' : 'height';
    const resized = reference.nodes[0].values[size] !== target.nodes[0].values[size];
    const node = pairs.get(change.element)![1]!;
    return {group, change, resized, content:node.content, inset:Math.abs(node.offset[axis])};
  }));
  const first = candidates.sort((a,b) => Number(b.resized) - Number(a.resized) ||
    Number(b.content) - Number(a.content) || b.group.length - a.group.length || a.inset - b.inset)[0];
  if (first) {
    const {group,change:lead} = first;
    result.lead = lead;
    const [a,b] = pairs.get(lead.element)!;
    const {trace,source} = await traceShift(reference,target,a!,b!,lead.property === 'x' ? 'x' : 'y',matches,region,probe);
    lead.trace = trace;
    if (source) {
      for (const change of group) {
        if (change === lead || !sharesSource(target,pairs.get(change.element)![1]!,source)) continue;
        change.trace = trace;
        trace.affected++;
      }
    }
    missing.unshift(...trace.missing);
  }
  const owners = [...changes.map(change => change.owner), result.lead?.trace?.inference?.owner];
  if (owners.some(owner => owner?.uncertain)) missing.push('unreadable stylesheet');
  return result;
}

type Finding = {
  role: string;
  property: string;
  description: string;
  ordinals: Set<string>;
  samples: Set<string>;
  origins: Set<string>;
};

function impact(property: string) {
  if (['missing','extra','visible','open','expanded'].includes(property)) return 0;
  if (/^(font-|line-height|letter-spacing|text-transform|color|background-color|opacity)/.test(property)) return 2;
  if (/^(wrapped|clipping|collision|overflow|white-space|flex-wrap|link|destination|focusable)/.test(property)) return 3;
  return 1;
}

function rank(finding: Finding) {
  if (finding.role === 'region' && ['width','height'].includes(finding.property)) return -2;
  if (['font-family','destination'].includes(finding.property)) return 4;
  // Prefer direct CSS changes to downstream shifts in every box.
  if (/^(x|y|height|width|available|grid-template-rows)$/.test(finding.property)) return 3;
  if (['font-size','color','visible','wrapped','overflow','clipping','collision','missing'].includes(finding.property)) return 0;
  return 1;
}

function visual(result: Comparison, {element,property}: Evidence) {
  const pair = result.pairs.get(element);
  if (!pair || !pair[0] || !pair[1]) return true;
  const [a,b] = pair;
  // The region's right margin depends on its absolute page position.
  if (!a.ordinal && property === 'available') return false;
  const paintsContent = a.content || b.content || a.directText || b.directText;
  if (property === 'visible') return paintsContent || !a.ordinal;
  if (!a.values.visible || !b.values.visible) return ['link','destination','open','expanded'].includes(property);
  if (!paintsContent && /^(font-|line-height|letter-spacing|text-transform|color)/.test(property)) return false;
  // A positioning mode or display type alone says nothing about what
  // changed on screen. Keep those properties available through detail.
  if (['display','position','visibility'].includes(property)) return false;
  if (/^(flex-|grid-|column-count)/.test(property)) {
    return ['x','y','width','height','wrapped','overflow'].some(key => a.values[key] !== b.values[key]);
  }
  return true;
}

// A background can become an inset img without changing its positioning
// area. Only describe a unique geometry match. The artwork may differ.
function insetImage(result: Comparison) {
  const pairs = [...result.pairs];
  const backgrounds = pairs.filter(([, [a,b]]) => a?.values['background-origin'] && b && !b.values['background-origin']);
  const images = pairs.filter(([, [a,b]]) => !a && b?.values['object-position']);
  if (backgrounds.length !== 1 || images.length !== 1) return;
  const [background, [a]] = backgrounds[0];
  const [image, [,b]] = images[0];
  const from = a!.values, to = b!.values;
  if (!['x','y','width','height'].every(key => from['background-' + key] === to['object-' + key]) ||
      from['background-size'] !== to['object-fit'] || from['background-position'] !== to['object-position']) return;
  return {background, image, description:background + ' ' + from['background-origin'] + ' and ' + image +
    ' same positioning area, ' + to['object-fit'] + ' at ' + to['object-position']};
}

// Report one shorthand line when all four sides or corners change alike.
// Detail still accepts each longhand, or the shorthand for all four.
function collapseSides(changes: Evidence[]) {
  const families = new Map<string, Evidence[]>();
  const family = (property: string) => {
    const corner = /^border-(?:top|bottom)-(?:left|right)-radius$/.test(property);
    const side = /^border-(?:top|right|bottom|left)-(width|style|color)$/.exec(property);
    return corner ? 'border-radius' : side ? 'border-' + side[1] : undefined;
  };
  for (const change of changes) {
    const name = family(change.property);
    if (!name) continue;
    const key = JSON.stringify([change.element, name, change.from, change.to, change.owner?.origin, change.owner?.uncertain]);
    if (!families.has(key)) families.set(key, []);
    families.get(key)!.push(change);
  }
  const merged = new Map<Evidence, Evidence | undefined>();
  for (const group of families.values()) {
    if (group.length !== 4) continue;
    group.forEach((change, index) => merged.set(change, index ? undefined : {...change, property:family(change.property)!}));
  }
  return changes.flatMap(change => {
    if (!merged.has(change)) return [change];
    const replacement = merged.get(change);
    return replacement ? [replacement] : [];
  });
}

export function summary(results: Map<string,Comparison>) {
  const byElement = new Map<string, Omit<Finding,'role'|'ordinals'> & {element: string}>();
  const leaders = new Set<string>();
  const explanations = new Map<string,Set<string>>();
  const coverage = new Map<string, Set<string>>();
  for (const [key, result] of results) {
    const note = (line: string) => {
      if (!coverage.has(line)) coverage.set(line,new Set());
      coverage.get(line)!.add(key);
    };
    const matched = result.matched ? result.matched + ' matched' : 'region matched, no matching descendants';
    note(matched + (result.extra.length ? ', intentional ' + result.extra.join(',') : '') +
      (result.subregions ? ', ' + result.subregions + ' subregions' : ''));
    for (const reason of new Set(result.missing)) note('unchecked ' + reason);
    const lead = result.lead;
    const inference = lead?.trace?.inference;
    const hosts = result.changes.find(change => change.owner?.unreadableHosts)?.owner?.unreadableHosts ??
      inference?.owner?.unreadableHosts;
    if (hosts) note('unreadable hosts ' + hosts.join(', '));
    if (lead && inference) {
      const affected = lead.trace!.affected;
      const line = 'possible ' + inference.element + ' ' + inference.property + ' ' +
        (inference.from === undefined ? '' : inference.from + ' -> ') + inference.to +
        ' for ' + lead.element + ' ' + lead.property +
        (affected > 1 ? ' (' + affected + ' affected)' : '');
      if (!explanations.has(line)) explanations.set(line,new Set());
      explanations.get(line)!.add(key);
    }
    const inset = insetImage(result);
    if (inset) note(inset.description);
    for (const change of collapseSides(result.changes)) {
      if (lead && change.trace && change.element.replace(/\d+$/, '') !== lead.element.replace(/\d+$/, '')) continue;
      const {element,property,from,to,owner} = change;
      if (inset && ((element === inset.image && property === 'extra') ||
          (element === inset.background && /^background-(x|y|width|height|origin|size|position)$/.test(property)))) continue;
      if (property !== 'ambiguous' && !visual(result,change)) continue;
      const delta = /^(x|y|width|height)$/.test(property) && typeof from === 'number' && typeof to === 'number'
        ? to - from : undefined;
      const description = delta !== undefined ? property + ' ' + (delta > 0 ? '+' : '') + delta + 'px'
        : property + (from === undefined && to === undefined ? '' : ' ' + (from ?? '-') + ' -> ' + (to ?? '-'));
      if (change === lead) leaders.add(element + '.' + description);
      const id = JSON.stringify([element,description]);
      if (!byElement.has(id)) byElement.set(id,{element,property,description,samples:new Set(),origins:new Set()});
      const finding = byElement.get(id)!;
      finding.samples.add(key);
      if (owner) finding.origins.add(owner.origin + (owner.uncertain ? ' (uncertain)' : ''));
    }
  }

  // Samples follow results order, so equal sets have identical keys. Only
  // combine elements when the same change affects the same samples.
  const groups = new Map<string, Finding>();
  for (const {element,property,description,samples,origins} of byElement.values()) {
    const role = element.replace(/\d+$/, '');
    const id = JSON.stringify([role,description,[...samples]]);
    if (!groups.has(id)) {
      groups.set(id,{role,property,description,ordinals:new Set(),samples,origins:new Set()});
    }
    const group = groups.get(id)!;
    group.ordinals.add(element.slice(role.length));
    for (const origin of origins) group.origins.add(origin);
  }
  const suffix = (keys: Set<string>) => ' @' + (keys.size === results.size ? 'all' : [...keys].join(','));
  const buckets: string[][] = [[],[],[],[]];

  const notes = [...coverage].map(([line,keys]) => line + suffix(keys));
  let truncated = false;
  // Reserve one representative shift ahead of CSS, defer the other descendants.
  let reservedShift = false;
  const sorted = [...groups.values()].sort((a,b) => rank(a) - rank(b) ||
    Number(b.property === 'wrapped' && b.samples.size === 1) - Number(a.property === 'wrapped' && a.samples.size === 1) ||
    b.samples.size - a.samples.size || b.ordinals.size - a.ordinals.size);
  for (const group of sorted) {
    const {role,property,description,ordinals,samples,origins} = group;
    const ids = [...ordinals];
    const origin = origins.size === 1 ? ' ' + [...origins][0] : '';
    const count = ids.length > 1 ? ' (' + ids.length + ' affected)' : '';
    const line = role + ids.slice(0,4).join(',') + ' ' + description + origin + count + suffix(samples);
    if (property === 'ambiguous') notes.push(line);
    else if (!reservedShift && ids.some(id => leaders.has(role + id + '.' + description))) {
      buckets[1].unshift(line);
      reservedShift = true;
    } else buckets[impact(property)].push(line);
    if (ids.length > 4) truncated = true;
  }

  // Keep region size ahead of a long run of width-specific explanations.
  buckets[1].splice(3,0,...Array.from(explanations,([line,keys]) => line + suffix(keys)));

  // Reserve space for coverage and share the remaining budget across impact
  // categories before printing in priority order. Keep individual detail intact.
  const tail: string[] = [];
  for (const line of notes) {
    if (JSON.stringify([...tail,line]).length <= 310) tail.push(line);
    else truncated = true;
  }
  const selected = buckets.map<string[]>(() => []);
  let remaining = 1250 - JSON.stringify(tail).length;
  for (let i = 0; buckets.some(bucket => i < bucket.length); i++) {
    buckets.forEach((bucket,index) => {
      if (!bucket[i]) return;
      const cost = JSON.stringify(bucket[i]).length + 1;
      if (cost > remaining) truncated = true;
      else {
        selected[index].push(bucket[i]);
        remaining -= cost;
      }
    });
  }
  // Keep matched totals at the end even when only a later width has gaps.
  tail.sort((a,b) => Number(/^\d+ matched/.test(a)) - Number(/^\d+ matched/.test(b)));
  return {lines:[...selected.flat(),...tail], truncated, detail:'detail(handle, element, property, sample)'};
}
