import { IMAGE_SIZES, LIMITS, type ImageSize } from '@slidezap/protocol';

/** Qualities tried, after the first one, when the deck does not fit. */
const RETRY_QUALITIES = [0.7, 0.6];
/** How far a single oversized image may be degraded before giving up. */
const MIN_IMAGE_QUALITY = 0.2;

export const DEFAULT_QUALITY = 0.82;

export interface RenderedPage {
  encode(size: ImageSize, quality: number): Promise<Blob>;
}

export interface EncodedImage {
  n: number;
  size: ImageSize;
  blob: Blob;
}

export type EncodeResult =
  | { ok: true; images: EncodedImage[]; quality: number }
  | { ok: false; reason: 'too_big_images' | 'aborted' };

export interface EncodeJob {
  pages: number;
  /** Pages are asked for one at a time; each is done with before the next one. */
  renderPage(n: number): Promise<RenderedPage>;
  quality?: number;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}

/** Null when the image cannot be brought under the size limit. */
async function fitImage(page: RenderedPage, size: ImageSize, quality: number) {
  for (let q = quality; ; q = Math.round((q - 0.1) * 100) / 100) {
    const blob = await page.encode(size, q);
    if (blob.size <= LIMITS.imageBytes) return blob;
    if (q - 0.1 < MIN_IMAGE_QUALITY) return null;
  }
}

/** Encodes every page within the per-image and per-deck limits. */
export async function encodeDeck(job: EncodeJob): Promise<EncodeResult> {
  const first = job.quality ?? DEFAULT_QUALITY;
  const qualities = [first, ...RETRY_QUALITIES.filter((q) => q < first)];
  const aborted = { ok: false, reason: 'aborted' } as const;

  passes: for (const quality of qualities) {
    const images: EncodedImage[] = [];
    let total = 0;
    job.onProgress?.(0, job.pages);
    for (let n = 1; n <= job.pages; n++) {
      if (job.signal?.aborted) return aborted;
      const page = await job.renderPage(n);
      for (const size of IMAGE_SIZES) {
        if (job.signal?.aborted) return aborted;
        const blob = await fitImage(page, size, quality);
        if (blob === null) return { ok: false, reason: 'too_big_images' };
        total += blob.size;
        images.push({ n, size, blob });
      }
      // No point in finishing a pass that is already over the limit.
      if (total > LIMITS.deckBytes) continue passes;
      job.onProgress?.(n, job.pages);
    }
    return job.signal?.aborted ? aborted : { ok: true, images, quality };
  }
  return { ok: false, reason: 'too_big_images' };
}
