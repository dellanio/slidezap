import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWebpEncoder, fitLongSide } from '../src/canvas.ts';

function stubCanvases(offscreenType: string | null, pageType: string) {
  const context = { drawImage: () => {} };
  vi.stubGlobal('document', {
    createElement: () => ({
      getContext: () => context,
      toBlob: (done: (blob: Blob) => void) => done(new Blob(['p'], { type: pageType })),
    }),
  });
  vi.stubGlobal(
    'OffscreenCanvas',
    offscreenType === null
      ? undefined
      : class {
          getContext = () => context;
          convertToBlob = async () => new Blob(['off'], { type: offscreenType ?? '' });
        },
  );
}

const encodeOnce = async () => {
  const encoder = await createWebpEncoder();
  const blob = await encoder?.({} as HTMLCanvasElement, 1, 1, 0.8);
  return blob?.text() ?? null;
};

afterEach(() => vi.unstubAllGlobals());

describe('createWebpEncoder', () => {
  it('uses OffscreenCanvas when it writes WebP', async () => {
    stubCanvases('image/webp', 'image/webp');
    expect(await encodeOnce()).toBe('off');
  });

  it.each([null, 'image/png'])('falls back to a page canvas (offscreen: %s)', async (type) => {
    stubCanvases(type, 'image/webp');
    expect(await encodeOnce()).toBe('p');
  });

  it('gives up when only PNG comes out', async () => {
    stubCanvases('image/png', 'image/png');
    expect(await createWebpEncoder()).toBeNull();
  });
});

describe('fitLongSide', () => {
  it('bounds the longest side and keeps the proportion', () => {
    expect(fitLongSide(960, 540, 1920)).toEqual({ width: 1920, height: 1080 });
    expect(fitLongSide(540, 960, 1920)).toEqual({ width: 1080, height: 1920 });
    expect(fitLongSide(720, 540, 1280)).toEqual({ width: 1280, height: 960 });
    expect(fitLongSide(10_000, 1, 1280)).toEqual({ width: 1280, height: 1 });
  });
});
