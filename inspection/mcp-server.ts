import { createHash, randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { InputError } from './site-egress.ts';
import { isHttpPage } from './capture.ts';
import { compareSample, detail, summary, type Comparison } from './compare.ts';
import { explain, type Sample } from './measure.ts';
import { PageReadError, readPage } from './read-page.ts';
import { withReadOnlyPage } from './runner.ts';

const MAX_WIDTHS = 16;
const DEFAULT_PROPERTIES = ['width', 'height', 'visible', 'overflow', 'display', 'font-size', 'color'];
const pageUrl = z.string().trim().max(4096).refine(
  value => {
    try { return isHttpPage(new URL(value)); }
    catch { return false; }
  },
  'Use an HTTP or HTTPS page URL without embedded credentials.',
).describe('User-named HTTP or HTTPS page URL without embedded credentials.');
const regionSelector = z.string().trim().min(1).max(500).describe('CSS selector matching one region.');
const viewportWidths = z.array(z.number().int().min(1).max(8192)).min(1).max(MAX_WIDTHS)
  .describe('CSS viewport widths. Defaults to 390 and 1440.');
const propertyName = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/)
  .describe('For image positioning areas use background-width, background-height, background-x, background-y, ' +
    'background-origin, background-size and background-position. For img use the object- prefix and object-fit.');
const annotations = {readOnlyHint:true, openWorldHint:true};

type SavedReference = {
  handle: string;
  region: string;
  samples: Map<string, Sample>;
  target?: {key: string; selector: string; widths: Set<number>; results: Map<string, Comparison>};
};

function reply(data: Record<string, unknown>, isError = false): CallToolResult {
  return {content:[{type:'text', text:JSON.stringify(data)}], structuredContent:data, isError};
}

export function createInspectionServer() {
  const server = new McpServer({name:'aimee-inspection', version:'1.0.0'});
  let saved: SavedReference | undefined;
  let pending = Promise.resolve();

  // A single capture runs at a time. Replace the saved reference only after a successful call.
  function run(signal: AbortSignal, action: () => Promise<CallToolResult>) {
    const result = pending.then(async () => {
      try {
        signal.throwIfAborted();
        return await action();
      } catch (error) {
        if (error instanceof PageReadError) {
          return reply({status:error.status, side:error.side, message:error.message}, true);
        }
        if (error instanceof InputError) {
          return reply({status:'destination-refused', message:'The page is outside the inspection network policy.'}, true);
        }
        return reply({status:'browser-unavailable', message:'Check that Google Chrome or Microsoft Edge can run locally.'}, true);
      }
    });
    pending = result.then(() => {});
    return result;
  }

  server.registerTool('inspect', {
    description:'Measure a user-named page and return a reference handle for later comparisons. Uses an isolated, read-only browser.',
    inputSchema:z.strictObject({
      url:pageUrl,
      region:regionSelector,
      widths:viewportWidths.optional(),
      element:z.number().int().nonnegative().default(0)
        .describe('Original element ordinal, such as 27 for heading27 in a comparison. 0 is the region.'),
      include:z.array(propertyName).min(1).max(16).default(DEFAULT_PROPERTIES)
        .describe('Measurement or CSS properties to return, with available style origin evidence.'),
    }),
    annotations,
  }, ({url, region, widths, element, include}, {signal}) => run(signal, async () => {
    const samples = new Map<string, Sample>();
    const evidence = new Map<string, unknown>();
    const loads = await withReadOnlyPage(url, reference => readPage(reference, 'page', url, {region, widths}, true,
      async ({key, sample, probe}) => {
        samples.set(key, sample);
        const missing = [...sample.missing];
        const node = sample.nodes.find(node => node.ordinal === element);
        if (!node) missing.push('element ordinal unavailable');
        const values = node ? Object.fromEntries(include.filter(key => Object.hasOwn(node.values, key)).map(key => [
          key, ['destination', 'font-family'].includes(key) ? 'withheld' : node.values[key],
        ])) : {};
        const styles = node && probe ? await explain(probe, region, element, include) : {};
        evidence.set(key, {width:sample.width, role:node?.role, values, styles, missing, truncated:sample.truncated});
      },
    ), {signal});
    signal.throwIfAborted();
    const handle = randomUUID();
    saved = {handle, region, samples};
    return reply({status:'ok', handle, loads, element, samples:Object.fromEntries(evidence)});
  }));

  server.registerTool('compare', {
    description:'Compare two user-named pages, or compare a new target against a saved reference. Returns compact visual differences. For a possible layout cause, request detail on the indicated x or y shift to see measured paths, inferred rule and gaps.',
    inputSchema:z.strictObject({
      referenceUrl:pageUrl.optional(),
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
  }, (input, {signal}) => run(signal, async () => {
    const {referenceUrl, referenceHandle, targetUrl, region, targetRegion, widths} = input;
    if (referenceHandle ? referenceUrl || region || widths : !referenceUrl || !region) {
      return reply({status:'invalid-input', message:'Supply referenceUrl and region, or only referenceHandle for the reference.'}, true);
    }
    const reference: SavedReference | undefined = referenceUrl && region
      ? {handle:randomUUID(), region, samples:new Map<string, Sample>()}
      : saved;
    if (!reference || (referenceHandle && reference.handle !== referenceHandle)) {
      return reply({status:'reference-unavailable', message:'Capture a new reference in this session.'}, true);
    }
    // A handle pins the reference selector, widths and samples. Only a
    // detail call can reuse the last successful target for that handle.
    const selector = targetRegion ?? (input.detail ? reference.target?.selector : undefined) ?? reference.region;
    const key = createHash('sha256').update(JSON.stringify([
      targetUrl,selector,input.draftRevision,input.pageState,
    ])).digest('hex');
    const cached = input.detail && reference.target?.key === key ? reference.target : undefined;
    const results = cached?.results ?? new Map<string, Comparison>();
    const targetWidths = cached?.widths ?? new Set<number>();
    // A failed refresh must not make earlier evidence look current.
    if (saved && !cached) saved.target = undefined;
    const referenceLoads = referenceUrl ? await withReadOnlyPage(referenceUrl, page => readPage(
      page, 'reference', referenceUrl, {region:reference.region, widths}, false,
      async ({key, sample}) => { reference.samples.set(key, sample); },
    ), {signal}) : 0;
    const targetLoads = cached ? 0 : await withReadOnlyPage(targetUrl, page => readPage(
      page, 'target', targetUrl, {region:selector, widths:[...reference.samples.keys()].map(Number)}, true,
      async ({key, sample, probe}) => {
        targetWidths.add(sample.width);
        results.set(key, await compareSample(reference.samples.get(key)!, sample, selector, {}, probe));
      },
    ), {signal});
    const loads = {reference:referenceLoads, target:targetLoads};
    signal.throwIfAborted();
    reference.target = {key, selector, widths:targetWidths, results};
    saved = reference;
    const {lines, truncated} = summary(results);
    const comparison = input.detail && results.get(input.detail.sample);
    return reply({
      status:'ok', handle:reference.handle, loads, referenceReads:referenceHandle ? 0 : reference.samples.size,
      widths:{reference:[...new Set([...reference.samples.values()].map(sample => sample.width))], target:[...targetWidths]},
      samples:[...results.keys()], lines, truncated,
      incomplete:[...results.values()].some(result => result.missing.length || result.changes.some(c => c.property === 'ambiguous')),
      detail:input.detail ? (comparison && detail(comparison, input.detail.element, input.detail.property)) ?? null : undefined,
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
