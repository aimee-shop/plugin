import { randomUUID } from 'node:crypto';
import type { Frame, Page } from 'playwright-core';
import { withInspectionPages } from './runner.ts';
import { capture, checkLocal, type Scope, type Selection } from './capture.ts';
import { compareSample, detail, summary, type Comparison, type Intent } from './compare.ts';
import type { Sample } from './measure.ts';

type Options = Scope & Intent;
type Saved = {
  handle: string;
  reference: Selection;
  options: Options;
  samples: Map<string, Sample>;
  results: Map<string, Comparison>;
  stale: boolean;
  detach: () => void;
};

// One private, serial comparison per session. No files, page globals or service.
export class Inspection {
  #saved?: Saved;

  release() {
    this.#saved?.detach();
    this.#saved = undefined;
  }

  compare(reference: Selection, target: Selection, options: Options) {
    this.release();
    return this.#run(reference,target,options);
  }

  detail(handle: string, element: string, property: string, sample: string) {
    const saved = this.#saved;
    const result = saved?.results.get(sample);
    if (!saved || saved.handle !== handle || saved.stale || !result) return {recapture:sample};
    return detail(result,element,property);
  }

  async verify(handle: string, target: Selection, reference?: Selection, options?: Options) {
    const saved = this.#saved;
    if (!saved || saved.handle !== handle) return {recapture:'all reference samples'};
    this.release();
    return this.#run(reference ?? saved.reference,target,options ?? saved.options,saved);
  }

  async #run(reference: Selection, target: Selection, options: Options, previous?: Saved) {
    if (reference.page === target.page) throw new Error('Select two different pages');
    checkLocal(target.page);
    const samples = new Map<string,Sample>();
    const results = new Map<string,Comparison>();
    const loads = {reference:0,target:0};
    const widths = {reference:new Set<number>(),target:new Set<number>()};
    const reuse = previous && !previous.stale && reference.page === previous.reference.page &&
      reference.revision === previous.reference.revision && reference.environment === previous.reference.environment &&
      JSON.stringify(options) === JSON.stringify(previous.options);
    if (!reuse) checkLocal(reference.page);
    let moved = false;
    const invalidate = (frame: Frame) => { if (frame === reference.page.mainFrame()) moved = true; };
    try {
      if (reuse) {
        for (const [key,sample] of previous.samples) samples.set(key,sample);
      } else {
        loads.reference = await capture(reference.page,options,false,async ({key,sample}) => { samples.set(key,sample); });
      }
      reference.page.on('framenavigated',invalidate);
      for (const sample of samples.values()) widths.reference.add(sample.width);
      loads.target = await capture(target.page,options,true,async ({key,sample,probe}) => {
        widths.target.add(sample.width);
        results.set(key,await compareSample(samples.get(key)!,sample,options.region,options,probe));
      });
      if (moved || reference.page.isClosed()) throw new Error('Reference changed');
    } catch {
      // Playwright errors can contain locators, signed navigation URLs and DOM excerpts.
      throw new Error('Local capture failed. Recapture both pages.');
    } finally {
      reference.page.off('framenavigated',invalidate);
    }
    const handle = previous?.handle ?? randomUUID();
    const saved: Saved = {
      handle, reference:{...reference}, options:structuredClone(options),
      samples, results, stale:false, detach:() => {},
    };
    const staleReference = (frame: Frame) => {
      if (frame === reference.page.mainFrame()) saved.stale = true;
    };
    const staleTarget = (frame: Frame) => {
      if (frame === target.page.mainFrame()) saved.results.clear();
    };
    const release = () => this.release();
    const expiry = setTimeout(release, 15 * 60_000).unref();
    reference.page.on('framenavigated', staleReference).on('close',release);
    target.page.on('framenavigated', staleTarget).on('close',release);
    saved.detach = () => {
      clearTimeout(expiry);
      reference.page.off('framenavigated', staleReference).off('close',release);
      target.page.off('framenavigated', staleTarget).off('close',release);
    };
    this.#saved = saved;
    return {
      handle, widths:{reference:[...widths.reference],target:[...widths.target]}, loads,
      referenceReads:reuse ? 0 : samples.size, samples:[...results.keys()],
      incomplete:[...results.values()].some(r => r.missing.length || r.changes.some(c => c.property === 'ambiguous')),
      ...summary(results),
    };
  }
}

// Keep compare, detail and verify in the same owned session.
export function withInspection<T>(run: (trial: Inspection, reference: Page, target: Page) => Promise<T>) {
  return withInspectionPages(async (reference, target) => {
    const trial = new Inspection();
    try {
      return await run(trial, reference, target);
    } finally {
      trial.release();
    }
  });
}
