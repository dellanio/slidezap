import type { DeckFinishRequest, DeckLink, DeckPhone, ImageSize } from '@slidezap/protocol';

export type InspectFailure = 'not_pdf' | 'too_big' | 'password' | 'too_many_pages' | 'corrupt';

export type InspectResult = { ok: true; pages: number } | { ok: false; reason: InspectFailure };

/** `no_webp`: this browser cannot encode WebP, so no image can be produced. */
export type IngestFailure = InspectFailure | 'too_big_images' | 'no_webp' | 'aborted';

/** Ready to be sent as is in `DeckFinishRequest`. `w` and `h` are those of the larger image. */
export type SlideMeta = DeckFinishRequest['slides'][number];

export interface SlideBlob {
  n: number;
  size: ImageSize;
  blob: Blob;
  sha256: string;
}

/** The words of the slides that could be read, and the colours of the presentation. */
export type PhoneReading = Pick<DeckPhone, 'own' | 'slides'>;

export type IngestResult =
  | {
      ok: true;
      slides: SlideMeta[];
      links: DeckLink[];
      phone: PhoneReading;
      images: SlideBlob[];
      quality: number;
    }
  | { ok: false; reason: IngestFailure };

export type WordsResult =
  | { ok: true; slides: SlideMeta[]; phone: PhoneReading }
  | { ok: false; reason: InspectFailure | 'aborted' };

export interface AssetOptions {
  /**
   * Same-origin folder holding a copy of `cmaps/`, `standard_fonts/`, `wasm/` and `iccs/` from
   * pdf.js. Without it nothing is fetched: non-embedded fonts fall back to the system ones, and
   * JBIG2 or JPEG 2000 pictures are left out.
   */
  assetsBaseUrl?: string;
}

export interface WordsOptions extends AssetOptions {
  signal?: AbortSignal;
  /** Title of a slide without text, for translation. */
  fallbackTitle?: (n: number) => string;
}

export interface ReadOptions extends WordsOptions {
  /** Pages finished in the current pass; starts over if the deck is encoded again. */
  onProgress?: (done: number, total: number) => void;
  /** WebP quality of the first pass, from 0 to 1. */
  quality?: number;
}
