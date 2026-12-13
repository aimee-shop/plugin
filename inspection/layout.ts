import { explain, type inspector, type LayoutBox, type NodeSample, type Owner, type Sample } from './measure.ts';

type Axis = 'x' | 'y';
type Step = {element: string; offset: number; size: number};
export type Trace = {
  affected: number;
  reference: Step[];
  target: Step[];
  inference?: {
    element: string;
    property: string;
    from?: string;
    to: string;
    previousStyle: boolean;
    owner?: Owner;
  };
  missing: string[];
};

function path(sample: Sample, node: NodeSample) {
  const result: LayoutBox[] = [];
  let box: LayoutBox | undefined = sample.boxes[sample.nodes.findIndex(n => n.ordinal === node.ordinal)];
  while (box && result.length < 9) {
    result.push(box);
    box = box.parent === undefined ? undefined : sample.boxes[box.parent];
  }
  return result;
}

const pixels = (value?: string) => value?.endsWith('px') ? parseFloat(value) : NaN;

// Use matched ancestors on this path only. Different markup can insert a
// wrapper on one side, so equal distance from the leaf is not a match.
export async function traceShift(
  reference: Sample, target: Sample, a: NodeSample, b: NodeSample, axis: Axis,
  matches: Map<number,number>, region: string, probe?: Awaited<ReturnType<typeof inspector>>,
) {
  const left = path(reference,a);
  const right = path(target,b);
  const size = axis === 'y' ? 'height' : 'width';
  const start = axis === 'y' ? 'top' : 'left';
  const end = axis === 'y' ? 'bottom' : 'right';
  const gap = axis === 'y' ? 'row-gap' : 'column-gap';
  const steps = (sample: Sample, boxes: LayoutBox[], prefix: string) => boxes.map((box,depth) => {
    const node = sample.nodes.find(n => n.ordinal === box.ordinal);
    const name = node ? node.role + node.ordinal : 'ancestor' + depth + '-of-' + boxes[0].ordinal;
    return {element:prefix + name, offset:box.offset[axis], size:box.size[size]};
  });
  const trace: Trace = {affected:1, missing:[], reference:steps(reference,left,''), target:steps(target,right,'target-')};
  if (left.at(-1)?.ordinal !== 0 || right.at(-1)?.ordinal !== 0) {
    trace.missing.push(trace.target[0].element + ' ' + axis + ' ancestor path');
  }
  const peers = right.map(box => box.ordinal === undefined ? undefined :
    left.find(other => other.ordinal !== undefined && matches.get(other.ordinal) === box.ordinal));
  const delta = b.offset[axis] - a.offset[axis];
  const growth = Number(target.nodes[0].values[size]) - Number(reference.nodes[0].values[size]);
  const candidate = (depth: number, property: string) => {
    const box = right[depth];
    return {depth,property,element:trace.target[depth].element,from:peers[depth]?.styles[property],
      to:box.styles[property],previousStyle:box.previousStyle};
  };
  const difference = (depth: number, property: string) =>
    pixels(right[depth].styles[property]) - pixels(peers[depth]?.styles[property]);
  const movement = (depth: number) => right[depth].offset[axis] - peers[depth]!.offset[axis];
  let found: ReturnType<typeof candidate> | undefined;
  for (let i = 0; i < right.length && !found; i++) {
    const box = right[i];
    if (box.ordinal === 0) break;
    const margin = 'margin-' + start;
    // A first block's margin can collapse through an extra wrapper. Require
    // both region growth and the observed inset before suggesting it.
    if (growth && box.offset[axis] === growth && (peers[i]
      ? difference(i,margin) === growth && movement(i) === growth
      : pixels(box.styles[margin]) === growth)) {
      found = candidate(i,margin);
      break;
    }
    if (!peers[i]) continue;
    const absolute = box.styles.position === 'absolute';
    const parent = absolute ? box.containingBlock : box.parent;
    if (parent === undefined) continue;
    const j = right.indexOf(target.boxes[parent]);
    if (j <= i) continue;
    if (!peers[j]) {
      // An inserted wrapper can account for the entire measured inset.
      // Keep its reference value absent instead of inventing a zero.
      if (!absolute && growth === delta && box.offset[axis] - right[j].offset[axis] === delta &&
          pixels(right[j].styles['padding-' + start]) === delta) found = candidate(j,'padding-' + start);
      continue;
    }
    const local = movement(i) - movement(j);
    if (!local || local !== delta) continue;
    // Resolved left/top can move merely because an end-anchored containing
    // block grew. Check its size before suggesting a positioning rule.
    if (absolute && difference(j,size) === local && difference(i,end) === 0 && difference(i,size) === 0) {
      found = candidate(j,size);
    } else if (box.styles.position !== 'static' && difference(i,start) === local) {
      found = candidate(i,start);
    } else if (difference(i,margin) === local) {
      found = candidate(i,margin);
    } else if (!absolute && difference(j,'padding-' + start) === local) {
      found = candidate(j,'padding-' + start);
    } else if (!absolute && difference(j,gap) === local) {
      found = candidate(j,gap);
    }
  }
  if (!found) {
    trace.missing.push(trace.target[0].element + ' ' + axis + ' layout cause');
    return {trace};
  }
  const {depth,property,element} = found;
  // Browsers resolve both sides of an inset even if only one was declared.
  const opposite = property === start && difference(depth,end) === -delta;
  const owners = probe ? await explain(probe,region,b.ordinal,opposite ? [start,end] : [property],depth) : {};
  const chosen = opposite && !owners[start]?.declaration && owners[end]?.declaration ? candidate(depth,end) : found;
  const owner = owners[chosen.property];
  trace.inference = {element,property:chosen.property,from:chosen.from,to:chosen.to,previousStyle:chosen.previousStyle,owner};
  const subject = element + ' ' + chosen.property;
  if (!owner?.declaration) trace.missing.push(subject + ' declaration');
  if (chosen.from === undefined) trace.missing.push(subject + ' reference counterpart');
  return {trace, source:right[depth]};
}

export function sharesSource(sample: Sample, node: NodeSample, source: LayoutBox) {
  return path(sample,node).includes(source);
}
