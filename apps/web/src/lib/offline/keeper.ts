/**
 * Puts every slide of a deck on this device, a few at a time, so that the big screen can go on
 * without a network. Nothing here touches the browser: the storage is handed in.
 */
export interface SlideStore {
  has(url: string): Promise<boolean>;
  /** Downloads the image and stores it. Rejects when either fails. */
  save(url: string, signal: AbortSignal): Promise<void>;
}

/** `network` is worth another try later; the other two are not. */
export type Problem = 'noSpace' | 'blocked' | 'network';

export interface KeepOptions {
  store: SlideStore;
  /** The image of each slide, in order. */
  urls: readonly string[];
  /** The slide on the wall, asked before each download. */
  current(): number;
  signal: AbortSignal;
  /** How many slides are stored, each time one more is. */
  onProgress(stored: number): void;
  wait?(ms: number, signal: AbortSignal): Promise<void>;
}

export const PARALLEL = 4;
export const RETRY_DELAYS_MS: readonly number[] = [500, 1500, 4000];

/** The first pending slide from the current one on; the earlier ones come after the last. */
export function nextSlide(
  pending: ReadonlySet<number>,
  current: number,
  total: number,
): number | null {
  const from = Math.min(Math.max(current, 1), total);
  for (let step = 0; step < total; step += 1) {
    const n = ((from - 1 + step) % total) + 1;
    if (pending.has(n)) return n;
  }
  return null;
}

/** What a failed write or download says about the next ones. */
export function problemOf(error: unknown): Problem {
  const name = error instanceof Error || error instanceof DOMException ? error.name : '';
  if (name === 'QuotaExceededError') return 'noSpace';
  return name === 'SecurityError' ? 'blocked' : 'network';
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done);
  });
}

export async function keepSlides(
  options: KeepOptions,
): Promise<{ stored: number; problem: Problem | null }> {
  const { store, urls, signal, wait = pause } = options;
  const pending = new Set(urls.map((_, index) => index + 1));
  let stored = 0;
  let problem: Problem | null = null;
  const stopped = () => signal.aborted || problem === 'noSpace' || problem === 'blocked';

  async function keep(url: string): Promise<void> {
    for (let attempt = 0; !stopped(); attempt += 1) {
      try {
        const known = await store.has(url);
        if (stopped()) return;
        if (!known) await store.save(url, signal);
        stored += 1;
        options.onProgress(stored);
        return;
      } catch (error) {
        if (signal.aborted) return;
        const found = problemOf(error);
        const delay = RETRY_DELAYS_MS[attempt];
        if (found !== 'network' || delay === undefined) {
          // A full disk or a blocked cache is never overwritten by a slow network.
          if (!stopped()) problem = found;
          return;
        }
        await wait(delay, signal);
      }
    }
  }

  async function worker(): Promise<void> {
    while (!stopped()) {
      const n = nextSlide(pending, options.current(), urls.length);
      if (n === null) return;
      pending.delete(n);
      await keep(urls[n - 1] ?? '');
    }
  }

  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return { stored, problem };
}
