import { randomUUID } from 'node:crypto';
import type { Page } from 'playwright-core';
import { openStorefront, withReadOnlyPage } from './runner.ts';
import { PageReadError, type PageSide } from './read-page.ts';

type Offer = {id: string; url: string};
type Session = Offer & {window: Awaited<ReturnType<typeof openStorefront>>; confirmed: boolean};
type Invalidate = (failedPage?: {url: string; signed: boolean}) => void;

export class AccessUnavailable extends Error {}

// Scoped to a single stdio connection. Only a fresh gate can authorize an
// offer. The client must opt in to each signed-in read with its task id.
export class StorefrontAccess {
  private offer?: Offer;
  private session?: Session;
  private timer?: NodeJS.Timeout;
  private invalidate: Invalidate;
  private stopped = false;

  constructor(invalidate: Invalidate) {
    this.invalidate = invalidate;
  }

  private touch() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.end(); }, 10 * 60_000);
    this.timer.unref();
  }

  async end() {
    clearTimeout(this.timer);
    this.offer = undefined;
    const session = this.session;
    this.session = undefined;
    if (session) {
      this.invalidate();
      await session.window.close();
    }
  }

  shutdown() {
    this.stopped = true;
    return this.end();
  }

  offerFor(url: string) {
    if (this.stopped || this.session || this.offer?.url === url || new URL(url).protocol !== 'https:') return;
    this.offer = {id:randomUUID(), url};
    this.touch();
    return this.offer.id;
  }

  async start(offerId: string, signal: AbortSignal) {
    const offer = this.offer;
    if (!offer || offer.id !== offerId || this.stopped) throw new AccessUnavailable();
    this.offer = undefined;
    clearTimeout(this.timer);
    this.invalidate();
    const id = randomUUID();
    let closed = false;
    const window = await openStorefront(offer.url, signal, () => {
      closed = true;
      if (this.session?.id === id) void this.end();
    });
    if (closed || this.stopped || signal.aborted) {
      await window.close();
      throw new AccessUnavailable();
    }
    this.session = {id, url:offer.url, window, confirmed:false};
    this.touch();
    return id;
  }

  check(id?: string) {
    if (this.stopped || (id && id !== this.session?.id)) throw new AccessUnavailable();
    if (id) this.touch();
  }

  matches(id: string | undefined, url: string) {
    return !!id && this.session?.id === id && new URL(this.session.url).origin === new URL(url).origin;
  }

  // When both pages share an origin, only the URL that prompted the
  // offer can be the signed-in side. Never guess from comparison order.
  comparisonSide(id: string | undefined, reference: string, target: string) {
    const ref = this.matches(id, reference);
    const dest = this.matches(id, target);
    if (ref && dest) {
      if (reference === this.session?.url) return 'reference';
      if (target === this.session?.url) return 'target';
      throw new AccessUnavailable();
    }
    return ref ? 'reference' : dest ? 'target' : undefined;
  }

  async read<T>(side: PageSide, url: string, id: string | undefined, signal: AbortSignal,
                run: (page: Page, signed: boolean) => Promise<T>) {
    this.check(id);
    const session = id ? this.session : undefined;
    const origin = new URL(url).origin;
    if (session && this.matches(id, url)) {
      if (!session.confirmed && session.url !== url) throw new AccessUnavailable();
      try {
        const result = await session.window.read(page => {
          // Confirmation binds the first attempt to the offered URL. Every
          // read still checks for a gate before taking any measurements.
          session.confirmed = true;
          return run(page, true);
        });
        this.check(id);
        return result;
      } catch (error) {
        if (this.session !== session) throw new AccessUnavailable();
        const failure = error instanceof PageReadError ? error :
          new PageReadError(side, 'page-error', 'Page navigation failed.', 'page-load-failed');
        if (failure.status === 'access-required') await this.end();
        else this.invalidate({url, signed:true});
        failure.site = origin;
        throw failure;
      }
    }
    try {
      return await withReadOnlyPage(url, page => run(page, false), {signal});
    } catch (error) {
      this.invalidate({url, signed:false});
      if (error instanceof PageReadError) error.site = origin;
      if (error instanceof PageReadError && error.status === 'access-required' && !signal.aborted) {
        error.offer = this.offerFor(url);
      }
      throw error;
    }
  }
}
