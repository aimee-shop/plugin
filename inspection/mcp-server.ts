import { createHash, randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { InputError } from './site-egress.ts';
import { isHttpPage } from './capture.ts';
import { compareSample, detail, summary, type Comparison } from './compare.ts';
import { expandProperty, explain, isBorderField, type Sample } from './measure.ts';
import { PageReadError, readPage } from './read-page.ts';
import { AccessUnavailable, StorefrontAccess } from './access.ts';

const MAX_WIDTHS = 16;
const DEFAULT_PROPERTIES = ['width', 'height', 'visible', 'overflow', 'display', 'font-size', 'color'];
const urlGuidance = 'Use an HTTP or HTTPS page URL without credentials, codes or signed links. ' +
  'Open protected previews (?preview=) in the existing browser.';
const pageUrl = z.string().trim().max(4096).refine(
  value => {
    try {
      const url = new URL(value);
      const sensitive = /(?:token|passw(?:or)?d|secret|signature|^auth|credential|session|api[_-]?key|^(?:key|sig|code|jwt|preview)$)/i;
      const fragment = new URLSearchParams(url.hash.slice(1).split('?').pop());
      return isHttpPage(url) && ![...url.searchParams.keys(), ...fragment.keys()].some(key => sensitive.test(key));
    }
    catch { return false; }
  },
  urlGuidance,
).describe(urlGuidance);
const regionSelector = z.string().trim().min(1).max(500).describe('CSS selector matching one region.');
const viewportWidths = z.array(z.number().int().min(1).max(8192)).min(1).max(MAX_WIDTHS)
  .describe('CSS viewport widths. Defaults to 390 and 1440.');
const propertyName = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/)
  .describe('For image positioning areas use background-width, background-height, background-x, background-y, ' +
    'background-origin, background-size and background-position. For img use the object- prefix and object-fit. ' +
    'Borders: border-top-width, border-top-style, border-top-color (and right, bottom, left), border-top-left-radius ' +
    '(and top-right, bottom-right, bottom-left), or border, border-width, border-style, border-color, border-radius, ' +
    'border-top for all matching longhands.');
// Sample-level gaps leave every requested value at that width unverified.
const sampleGaps: [string, string][] = [['requested width unavailable', 'width-unavailable'], ['fonts/layout timeout', 'layout-unstable']];
const annotations = {readOnlyHint:true, openWorldHint:true};

const accessId = z.string().uuid().optional().describe(
  'Only after the user confirms sign-in, pass the accessId for this task. Never reuse in another task.',
);

type SavedReference = {
  accessId?: string;
  signed: boolean;
  pageKey: string;
  handle: string;
  region: string;
  samples: Map<string, Sample>;
  target?: {
    pageKey: string;
    selector: string;
    capture?: {key: string; widths: Set<number>; results: Map<string, Comparison>};
  };
};

function pageKey(url: string, signed: boolean) {
  return createHash('sha256').update(JSON.stringify([new URL(url).href, signed])).digest('hex');
}

function reply(data: Record<string, unknown>, isError = false): CallToolResult {
  return {content:[{type:'text', text:JSON.stringify(data)}], structuredContent:data, isError};
}

export function createInspectionServer() {
  const server = new McpServer({name:'aimee-inspection', version:'1.0.0'});
  let saved: SavedReference | undefined;
  const access = new StorefrontAccess(failed => {
    if (!saved) return;
    if (!failed) { saved = undefined; return; }
    const key = pageKey(failed.url, failed.signed);
    // A failed reference invalidates its dependents. A failed target
    // retains the reference and selector, but detail must reload the target.
    if (saved.pageKey === key) saved = undefined;
    else if (saved.target?.pageKey === key) saved.target.capture = undefined;
  });
  server.server.onclose = () => { void access.shutdown(); };
  let pending = Promise.resolve();

  // A single capture runs at a time. Replace the saved reference only after a successful call.
  function run(signal: AbortSignal, id: string | undefined, action: () => Promise<CallToolResult>) {
    const result = pending.then(async () => {
      const cancel = () => { if (id) void access.end(); };
      try {
        access.check(id);
        signal.addEventListener('abort', cancel, {once:true});
        signal.throwIfAborted();
        const result = await action();
        signal.throwIfAborted();
        access.check(id);
        return result;
      } catch (error) {
        if (error instanceof PageReadError) {
          if (error.offer) return reply({
            status:error.status, side:error.side, site:error.site, offer:error.offer,
            message:'Offer a temporary sign-in window once. Only start with user consent. Never request login details.',
          }, true);
          return reply({
            status:error.status, side:error.side, site:error.site, message:error.message,
            ...(error.code && {code:error.code}),
            ...(error.reason && {reason:error.reason}),
          }, true);
        }
        if (error instanceof AccessUnavailable) {
          return reply({status:'access-unavailable', message:'Use the existing signed-in browser or mark checks unverified.'}, true);
        }
        if (error instanceof InputError) {
          return reply({status:'destination-refused', message:'The page is outside the inspection network policy.'}, true);
        }
        return reply({status:'browser-unavailable', message:'Check that Google Chrome or Microsoft Edge can run locally or mark checks unverified.'}, true);
      } finally {
        signal.removeEventListener('abort', cancel);
      }
    });
    pending = result.then(() => {});
    return result;
  }

  server.registerTool('storefront_access', {
    description:'Start only after user approval of the offered site. The person signs in directly. End on decline, cancellation or task completion.',
    inputSchema:z.strictObject({
      action:z.enum(['start','end']),
      offer:z.string().uuid().optional().describe('Required for start. Use the offer returned for this gated page.'),
    }),
    annotations:{openWorldHint:true, destructiveHint:false},
  }, ({action, offer}, {signal}) => run(signal, undefined, async () => {
    if (action === 'end') {
      await access.end();
      return reply({status:'ended'});
    }
    if (!offer) throw new AccessUnavailable();
    const accessId = await access.start(offer, signal);
    return reply({status:'waiting-for-user', accessId,
      message:'Sign in directly in the window. Wait for confirmation before retrying the original request with accessId.'});
  }));

  server.registerTool('inspect', {
    description:'Measure a user-named page and return a reference handle for later comparisons. Uses an isolated, read-only browser.',
    inputSchema:z.strictObject({
      accessId, url:pageUrl,
      region:regionSelector,
      widths:viewportWidths.optional(),
      element:z.number().int().nonnegative().default(0)
        .describe('Original element ordinal, such as 27 for heading27 in a comparison. 0 is the region.'),
      include:z.array(z.union([propertyName, z.string().regex(/^--[\w-]{1,98}$/)])).min(1).max(16).default(DEFAULT_PROPERTIES)
        .describe('Measurements, CSS properties or custom properties such as --aimee-max-width. Check incomplete, unchecked and missing for gaps.'),
    }),
    annotations,
  }, ({accessId:id, url, region, widths, element, include}, {signal}) => run(signal, id, async () => {
    const samples = new Map<string, Sample>();
    const evidence = new Map<string, unknown>();
    const requested = [...new Set(include.flatMap(expandProperty))];
    let incomplete = false;
    const loads = await access.read('page', url, id, signal, (reference, signed) => readPage(reference, 'page', url, {region, widths, signed}, true,
      async ({key, sample, probe}) => {
        samples.set(key, sample);
        const missing = [...sample.missing];
        // Every requested property gets a value or a reason code here.
        const unchecked: Record<string, string> = {};
        const node = sample.nodes.find(node => node.ordinal === element);
        if (!node) missing.push('element ordinal unavailable');
        // Computed borders of an unrendered element are not painted values.
        const hidden = (property: string) => !!node && !node.values.visible && isBorderField(property);
        const measured = requested.filter(property => !hidden(property));
        const values = node ? Object.fromEntries(measured.filter(key => Object.hasOwn(node.values, key)).map(key => [
          key, ['destination', 'font-family'].includes(key) ? 'withheld' : node.values[key],
        ])) : {};
        const styles = node && probe ? await explain(probe, region, element, measured) : {};
        const gap = sampleGaps.find(([text]) => sample.missing.includes(text))?.[1];
        for (const property of requested) {
          if (!Object.hasOwn(values, property) && Object.hasOwn(styles, property)) values[property] = styles[property].computed;
          if (Object.hasOwn(values, property)) {
            if (gap) unchecked[property] = gap;
            continue;
          }
          const [code, reason] = !node ? ['element-unavailable', 'element ordinal unavailable']
            : hidden(property) ? ['element-hidden', 'element hidden at this width']
            : property.startsWith('--') ? ['no-computed-value', 'custom property has no computed value']
            : ['unsupported-property', 'measurement unavailable or unsupported'];
          unchecked[property] = code;
          missing.push(property + ': ' + reason);
        }
        const complete = !Object.keys(unchecked).length;
        if (!complete) incomplete = true;
        evidence.set(key, {width:sample.width, role:node?.role, values, styles, missing, truncated:sample.truncated,
          complete, ...(!complete && {unchecked})});
      },
    ));
    signal.throwIfAborted();
    const handle = randomUUID();
    access.check(id);
    const signed = access.matches(id, url);
    saved = {handle, region, samples, accessId:id, signed, pageKey:pageKey(url, signed)};
    return reply({status:'ok', handle, loads, element, incomplete, samples:Object.fromEntries(evidence)});
  }));

  server.registerTool('compare', {
    description:'Compare two user-named pages, or compare a new target against a saved reference. Returns compact visual differences. For a possible layout cause, request detail on the indicated x or y shift to see measured paths, inferred rule and gaps.',
    inputSchema:z.strictObject({
      accessId, referenceUrl:pageUrl.optional(),
      referenceHandle:z.string().uuid().optional(),
      targetUrl:pageUrl,
      region:regionSelector.optional().describe('Required with referenceUrl. Omit with referenceHandle to reuse the saved selector.'),
      targetRegion:regionSelector.optional().describe('Target selector if it differs from the reference selector. Detail defaults to the last target selector.'),
      widths:viewportWidths.optional().describe('Omit with referenceHandle to reuse the saved widths.'),
      draftRevision:z.string().min(1).max(256).optional()
        .describe('Opaque target draft revision. Change after edits at the same URL.'),
      pageState:z.string().min(1).max(256).optional()
        .describe('Opaque target state revision. Change when relevant content or styles change.'),
      detail:z.strictObject({
        element:z.string().min(1).max(40).describe('Element identifier from a comparison, such as heading3.'),
        property:propertyName,
        sample:z.string().regex(/^\d{1,4}$/).describe('Requested width as a string, such as "390".'),
      }).optional().describe('Reuse matching measurements with referenceHandle. Omit detail to force a fresh target read.'),
    }),
    annotations,
  }, (input, {signal}) => run(signal, input.accessId, async () => {
    const {accessId:id, referenceUrl, referenceHandle, targetUrl, region, targetRegion, widths} = input;
    if (referenceHandle ? referenceUrl || region || widths : !referenceUrl || !region) {
      return reply({status:'invalid-input', message:'Supply referenceUrl and region, or only referenceHandle for the reference.'}, true);
    }
    let reference = saved;
    if (referenceUrl && region) {
      const signed = access.comparisonSide(id, referenceUrl, targetUrl) === 'reference';
      reference = {accessId:id, signed, pageKey:pageKey(referenceUrl, signed),
        handle:randomUUID(), region, samples:new Map<string, Sample>()};
    }
    if (!reference || reference.accessId !== id || (referenceHandle && reference.handle !== referenceHandle)) {
      return reply({status:'reference-unavailable', message:'Capture a new reference in this session.'}, true);
    }
    // A handle pins the reference selector, widths and samples. Only a
    // detail call can reuse the last successful target for that handle.
    const selector = targetRegion ?? (input.detail ? reference.target?.selector : undefined) ?? reference.region;
    const key = createHash('sha256').update(JSON.stringify([
      targetUrl,selector,input.draftRevision,input.pageState,
    ])).digest('hex');
    const cached = input.detail && reference.target?.capture?.key === key ? reference.target.capture : undefined;
    const results = cached?.results ?? new Map<string, Comparison>();
    const targetWidths = cached?.widths ?? new Set<number>();
    const referenceLoads = referenceUrl ? await access.read('reference', referenceUrl, reference.signed ? id : undefined, signal, (page, signed) => readPage(
      page, 'reference', referenceUrl, {region:reference.region, widths, signed}, false,
      async ({key, sample}) => { reference.samples.set(key, sample); },
    )) : 0;
    const targetId = reference.signed ? undefined : id;
    const targetLoads = cached ? 0 : await access.read('target', targetUrl, targetId, signal, (page, signed) => readPage(
      page, 'target', targetUrl, {region:selector, signed, widths:[...reference.samples.keys()].map(Number)}, true,
      async ({key, sample, probe}) => {
        targetWidths.add(sample.width);
        results.set(key, await compareSample(reference.samples.get(key)!, sample, selector, {}, probe));
      },
    ));
    const loads = {reference:referenceLoads, target:targetLoads};
    signal.throwIfAborted();
    access.check(id);
    reference.target = {pageKey:pageKey(targetUrl, access.matches(targetId, targetUrl)), selector,
      capture:{key, widths:targetWidths, results}};
    saved = reference;
    const {lines, truncated} = summary(results);
    const comparison = input.detail && results.get(input.detail.sample);
    const found = input.detail && comparison ? detail(comparison, input.detail.element, input.detail.property) : undefined;
    return reply({
      status:'ok', handle:reference.handle, loads, referenceReads:referenceHandle ? 0 : reference.samples.size,
      widths:{reference:[...new Set([...reference.samples.values()].map(sample => sample.width))], target:[...targetWidths]},
      samples:[...results.keys()], lines, truncated,
      incomplete:[...results.values()].some(result => result.missing.length || result.changes.some(c => c.property === 'ambiguous')),
      detail:input.detail ? found ?? null : undefined,
      ...(input.detail && !found && {detailReason:!comparison ? 'sample-unavailable'
        : comparison.pairs.has(input.detail.element) ? 'property-unavailable' : 'element-unavailable'}),
    });
  }));

  return server;
}

async function startServer() {
  const server = createInspectionServer();
  const stop = () => { void server.close(); };
  process.stdin.once('end', stop);
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  await server.connect(new StdioServerTransport());
}

if (typeof require !== 'undefined' && require.main === module) {
  void startServer().catch(() => {
    console.error('Could not start the local inspection MCP server.');
    process.exitCode = 1;
  });
}
