import { LIMITS, type ImageSize } from '@slidezap/protocol';
import { describe, expect, it } from 'vitest';
import { encodeDeck, type EncodeJob } from '../src/budget.ts';

/** A fake page whose image weighs whatever `bytes` says; a fake blob keeps the test light. */
function job(
  pages: number,
  bytes: (n: number, size: ImageSize, quality: number) => number,
  extra: Partial<EncodeJob> = {},
) {
  const calls: [number, ImageSize, number][] = [];
  const rendered: number[] = [];
  const spec: EncodeJob = {
    pages,
    async renderPage(n) {
      rendered.push(n);
      return {
        async encode(size, quality) {
          calls.push([n, size, quality]);
          return { size: bytes(n, size, quality), type: 'image/webp' } as Blob;
        },
      };
    },
    ...extra,
  };
  return { calls, rendered, run: () => encodeDeck(spec) };
}

describe('encodeDeck', () => {
  it('encodes both sizes of each page at 0.82', async () => {
    const progress: [number, number][] = [];
    const { calls, run } = job(2, () => 1000, {
      onProgress: (done, total) => progress.push([done, total]),
    });
    const result = await run();
    expect(result).toMatchObject({ ok: true, quality: 0.82 });
    expect(calls).toEqual([
      [1, 1280, 0.82],
      [1, 1920, 0.82],
      [2, 1280, 0.82],
      [2, 1920, 0.82],
    ]);
    expect(progress).toEqual([
      [0, 2],
      [1, 2],
      [2, 2],
    ]);
  });

  it('encodes the deck again at 0.7 and 0.6 until it fits in 25 MB', async () => {
    // 20 pages of two images: over the limit at 0.82 and 0.7, within it at 0.6.
    const { run } = job(20, (_n, _size, quality) => (quality > 0.6 ? 1_000_000 : 500_000));
    const result = await run();
    expect(result).toMatchObject({ ok: true, quality: 0.6 });
    expect(result.ok && result.images).toHaveLength(40);
  });

  it('gives up when the deck does not fit even at 0.6', async () => {
    const { run, rendered } = job(30, () => 1_000_000);
    expect(await run()).toEqual({ ok: false, reason: 'too_big_images' });
    // Each pass stops as soon as it is over the limit.
    expect(rendered).toHaveLength(3 * 14);
  });

  it('lowers the quality of an oversized image alone', async () => {
    const { calls, run } = job(2, (n, size, quality) =>
      n === 2 && size === 1920 && quality > 0.65 ? LIMITS.imageBytes + 1 : 1000,
    );
    expect(await run()).toMatchObject({ ok: true, quality: 0.82 });
    expect(calls.filter(([n, size]) => n === 2 && size === 1920).map((c) => c[2])).toEqual([
      0.82, 0.72, 0.62,
    ]);
    expect(calls.filter(([n]) => n === 1).map((c) => c[2])).toEqual([0.82, 0.82]);
  });

  it('refuses a page that never gets under 1.5 MB', async () => {
    const { run } = job(1, () => LIMITS.imageBytes + 1);
    expect(await run()).toEqual({ ok: false, reason: 'too_big_images' });
  });

  it('starts from the quality asked for and never retries above it', async () => {
    const { calls, run } = job(30, () => 1_000_000, { quality: 0.65 });
    await run();
    expect([...new Set(calls.map((c) => c[2]))]).toEqual([0.65, 0.6]);
  });

  it('stops between pages when aborted', async () => {
    const controller = new AbortController();
    const { rendered, run } = job(5, () => 10, {
      signal: controller.signal,
      onProgress: (done) => {
        if (done === 2) controller.abort();
      },
    });
    expect(await run()).toEqual({ ok: false, reason: 'aborted' });
    expect(rendered).toEqual([1, 2]);
  });
});
