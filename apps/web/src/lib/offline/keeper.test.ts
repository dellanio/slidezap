import { describe, expect, it, vi } from 'vitest';
import {
  keepSlides,
  nextSlide,
  PARALLEL,
  problemOf,
  RETRY_DELAYS_MS,
  type KeepOptions,
  type SlideStore,
} from './keeper.ts';

const urls = Array.from({ length: 12 }, (_, i) => `/img/deck/${i + 1}`);

function options(store: SlideStore, extra: Partial<KeepOptions> = {}): KeepOptions {
  return {
    store,
    urls,
    current: () => 1,
    signal: new AbortController().signal,
    onProgress: () => {},
    wait: () => Promise.resolve(),
    ...extra,
  };
}

function memoryStore(stored: string[] = [], save?: SlideStore['save']) {
  const have = new Set(stored);
  const saved: string[] = [];
  const store: SlideStore = {
    has: (url) => Promise.resolve(have.has(url)),
    async save(url, signal) {
      await save?.(url, signal);
      saved.push(url);
      have.add(url);
    },
  };
  return { store, saved };
}

describe('the order of the downloads', () => {
  it('takes the slide on the wall and the ones after it, then the earlier ones', () => {
    const pending = new Set([1, 2, 3, 4, 5]);
    const order: number[] = [];
    for (let n = nextSlide(pending, 4, 5); n !== null; n = nextSlide(pending, 4, 5)) {
      order.push(n);
      pending.delete(n);
    }
    expect(order).toEqual([4, 5, 1, 2, 3]);
  });

  it('stays inside the deck', () => {
    expect(nextSlide(new Set([1, 3]), 9, 3)).toBe(3);
    expect(nextSlide(new Set([1, 3]), 0, 3)).toBe(1);
    expect(nextSlide(new Set(), 1, 3)).toBeNull();
  });

  it('follows the wall while it downloads', async () => {
    let current = 1;
    const { store, saved } = memoryStore([], (url) => {
      if (url === urls[0]) current = 10;
      return Promise.resolve();
    });
    await keepSlides(options(store, { current: () => current }));
    expect(saved.indexOf(urls[9] ?? '')).toBeLessThan(saved.indexOf(urls[5] ?? ''));
  });
});

describe('keeping the slides', () => {
  it('stores every slide, four at a time', async () => {
    let running = 0;
    let most = 0;
    const { store, saved } = memoryStore([], async () => {
      most = Math.max(most, (running += 1));
      await new Promise((resolve) => setTimeout(resolve, 1));
      running -= 1;
    });
    const progress: number[] = [];
    const result = await keepSlides(options(store, { onProgress: (n) => progress.push(n) }));
    expect(result).toEqual({ stored: 12, problem: null });
    expect(most).toBe(PARALLEL);
    expect(saved).toHaveLength(12);
    expect(progress).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  });

  it('does not download what is already stored', async () => {
    const { store, saved } = memoryStore(urls.slice(0, 9));
    expect(await keepSlides(options(store))).toEqual({ stored: 12, problem: null });
    expect(saved).toEqual(urls.slice(9));
  });

  it('tries again after a failed download', async () => {
    const tries = new Map<string, number>();
    const wait = vi.fn(() => Promise.resolve());
    const { store } = memoryStore([], (url) => {
      const n = (tries.get(url) ?? 0) + 1;
      tries.set(url, n);
      return n < 3 ? Promise.reject(new TypeError('offline')) : Promise.resolve();
    });
    expect(await keepSlides(options(store, { wait }))).toEqual({ stored: 12, problem: null });
    expect(wait).toHaveBeenCalledTimes(24);
  });

  it('gives a slide up after the last try and goes on with the others', async () => {
    let attempts = 0;
    const { store } = memoryStore([], (url) => {
      if (url !== urls[2]) return Promise.resolve();
      attempts += 1;
      return Promise.reject(new TypeError('offline'));
    });
    expect(await keepSlides(options(store))).toEqual({ stored: 11, problem: 'network' });
    expect(attempts).toBe(RETRY_DELAYS_MS.length + 1);
  });

  it.each([
    ['QuotaExceededError', 'noSpace'],
    ['SecurityError', 'blocked'],
  ])('stops at once on %s', async (name, problem) => {
    let attempts = 0;
    const { store } = memoryStore([], () => {
      attempts += 1;
      return Promise.reject(new DOMException('no', name));
    });
    expect(await keepSlides(options(store))).toEqual({ stored: 0, problem });
    expect(attempts).toBeLessThanOrEqual(PARALLEL);
  });

  it('downloads nothing more once stopped', async () => {
    const controller = new AbortController();
    let attempts = 0;
    const { store } = memoryStore([], () => {
      attempts += 1;
      controller.abort();
      return Promise.reject(new DOMException('stopped', 'AbortError'));
    });
    await keepSlides(options(store, { signal: controller.signal }));
    expect(attempts).toBe(1);
  });

  it('reads the kind of failure', () => {
    expect(problemOf(new DOMException('', 'QuotaExceededError'))).toBe('noSpace');
    expect(problemOf(new TypeError('fetch failed'))).toBe('network');
    expect(problemOf('?')).toBe('network');
  });
});
