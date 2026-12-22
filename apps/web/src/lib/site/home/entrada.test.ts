import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COUNTING, countVotes } from './entrada.ts';

describe('the count of the sample poll', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('only goes up, to the numbers of the pictures', () => {
    for (const [index, [up, down]] of COUNTING.entries()) {
      const [before, against] = COUNTING[index - 1] ?? [0, 0];
      expect(up).toBeGreaterThan(before);
      expect(down).toBeGreaterThan(against);
    }
    expect(COUNTING.at(-1)).toEqual([86, 31]);
  });

  it('starts at the first count and rests at the last', () => {
    const set = vi.fn<(index: number) => void>();
    countVotes(set, 100);
    expect(set.mock.calls).toEqual([[0]]);
    vi.advanceTimersByTime(5000);
    expect(set.mock.calls.map(([index]) => index)).toEqual([...COUNTING.keys()]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops when the picture leaves', () => {
    const set = vi.fn<(index: number) => void>();
    countVotes(set, 100)();
    vi.advanceTimersByTime(1000);
    expect(set).toHaveBeenCalledOnce();
  });
});
