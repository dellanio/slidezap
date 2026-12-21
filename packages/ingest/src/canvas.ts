/** Turning a rendered page into WebP. */

export type WebpEncoder = (
  source: HTMLCanvasElement,
  width: number,
  height: number,
  quality: number,
) => Promise<Blob>;

const WEBP = 'image/webp';

/** Size of an image whose longest side is `longSide`, keeping the proportion. */
export function fitLongSide(width: number, height: number, longSide: number) {
  const scale = longSide / Math.max(width, height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function draw(
  context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null,
  source: HTMLCanvasElement,
  width: number,
  height: number,
) {
  if (!context) throw new Error('No 2d context');
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, width, height);
}

const offscreen: WebpEncoder = async (source, width, height, quality) => {
  const canvas = new OffscreenCanvas(width, height);
  draw(canvas.getContext('2d'), source, width, height);
  return canvas.convertToBlob({ type: WEBP, quality });
};

const onPage: WebpEncoder = async (source, width, height, quality) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), source, width, height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Canvas encoding failed'))),
      WEBP,
      quality,
    );
  });
};

/**
 * Picks the encoder this browser has, or null when it cannot produce WebP at all. Browsers that
 * lack the format silently hand out PNG instead, so the type of a trial image is what counts.
 */
export async function createWebpEncoder(): Promise<WebpEncoder | null> {
  if (typeof document === 'undefined') return null;
  const probe = document.createElement('canvas');
  probe.width = probe.height = 2;
  const candidates = typeof OffscreenCanvas === 'undefined' ? [onPage] : [offscreen, onPage];
  for (const encoder of candidates) {
    try {
      if ((await encoder(probe, 2, 2, 0.8)).type === WEBP) return encoder;
    } catch {
      // Try the next one.
    }
  }
  return null;
}
