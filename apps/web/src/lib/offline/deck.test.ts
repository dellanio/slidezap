import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDeckKeeper, LATER_MS, type OfflineStatus } from './deck.ts';
import type { SlideStore } from './keeper.ts';

const urls = ['/img/d/a', '/img/d/b'];

function keeper(store: SlideStore, shell = true) {
  const seen: OfflineStatus[] = [];
  const made = createDeckKeeper({
    store,
    urls,
    current: () => 1,
    shell: () => Promise.resolve(shell),
    onStatus: (status) => seen.push(status),
  });
  return { ...made, seen, last: () => seen.at(-1) };
}

const stored: SlideStore = { has: () => Promise.resolve(true), save: () => Promise.resolve() };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the status of the deck', () => {
  it('is ready only once every slide and the page are stored', async () => {
    const run = keeper(stored);
    await vi.runAllTimersAsync();
    expect(run.seen.slice(0, -1).every((status) => status.phase === 'saving')).toBe(true);
    expect(run.last()).toEqual({ phase: 'ready', stored: 2, total: 2 });
  });

  it('is never ready when the page cannot be stored', async () => {
    const run = keeper(stored, false);
    await vi.runAllTimersAsync();
    expect(run.last()).toEqual({ phase: 'blocked', stored: 2, total: 2 });
  });

  it('says there is no room', async () => {
    const run = keeper({
      has: () => Promise.resolve(false),
      save: () => Promise.reject(new DOMException('full', 'QuotaExceededError')),
    });
    await vi.runAllTimersAsync();
    expect(run.last()).toEqual({ phase: 'noSpace', stored: 0, total: 2 });
    const reports = run.seen.length;
    run.retry();
    await vi.runAllTimersAsync();
    expect(run.seen).toHaveLength(reports);
  });

  it('goes on saving after network failures, later or on a reconnection', async () => {
    let online = false;
    const save = () => (online ? Promise.resolve() : Promise.reject(new TypeError('offline')));
    const run = keeper({ has: () => Promise.resolve(false), save });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(run.last()).toEqual({ phase: 'saving', stored: 0, total: 2 });
    online = true;
    await vi.advanceTimersByTimeAsync(LATER_MS);
    expect(run.last()?.phase).toBe('ready');
  });

  it('says nothing after being stopped', async () => {
    const run = keeper(stored);
    run.stop();
    await vi.runAllTimersAsync();
    expect(run.seen).toEqual([{ phase: 'saving', stored: 0, total: 2 }]);
  });
});
