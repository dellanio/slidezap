import { describe, expect, it, vi } from 'vitest';
import { around, warmer, type Warmable } from './warm.ts';

describe('the images around the wall', () => {
  it('are the one before, the one on it and the two after', () => {
    const images = Array.from({ length: 9 }, (_, i) => ({ n: i + 1 }));
    expect(around(images, 4).map((image) => image.n)).toEqual([3, 4, 5, 6]);
    expect(around(images, 1).map((image) => image.n)).toEqual([1, 2, 3]);
  });

  it('are decoded once and dropped when left behind', async () => {
    const made: Warmable[] = [];
    let fail = false;
    const warm = warmer(() => {
      const image = {
        src: '',
        decode: vi.fn(() => (fail ? Promise.reject(new Error('x')) : Promise.resolve())),
      };
      made.push(image);
      return image;
    });
    warm(['a', 'b']);
    warm(['b', 'c']);
    expect(made.map((image) => image.src)).toEqual(['a', 'b', 'c']);
    warm(['a']);
    expect(made).toHaveLength(4);

    // One that failed is asked for again.
    fail = true;
    warm(['d']);
    await Promise.resolve();
    await Promise.resolve();
    warm(['d']);
    expect(made).toHaveLength(6);
  });
});
