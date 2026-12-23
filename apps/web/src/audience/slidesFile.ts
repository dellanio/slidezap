/**
 * The slides of a talk as a PDF, made on the phone out of the pictures the talk has shown.
 * Downloaded when somebody asks for the file.
 */
import type { PublicState } from '@slidezap/protocol';
import { pdfOf, type PdfPage } from './pdf.ts';
import { slidesToTake } from './view.ts';

/** Pictures on their way at a time: enough to hide the wait between them, few in memory. */
const AT_A_TIME = 4;
const ATTEMPTS = 3;
const TIMEOUT_MS = 30_000;
const JPEG_QUALITY = 0.85;

/** The browser pieces, replaceable in tests. */
export interface Studio<T> {
  load(url: string): Promise<T>;
  /** Called for one picture at a time. */
  paint(picture: T): Promise<PdfPage>;
  wait(ms: number): Promise<void>;
}

async function insist<T>(studio: Studio<T>, url: string): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await studio.load(url);
    } catch (error) {
      if (attempt >= ATTEMPTS) throw error;
      await studio.wait(attempt * 1000);
    }
  }
}

/** Rejects when some picture cannot be had: a file with slides missing would pass for whole. */
export async function slidesPdf<T>(
  room: PublicState,
  onProgress: (done: number) => void,
  studio: Studio<T>,
): Promise<Blob> {
  const urls = slidesToTake(room).map((slide) => `/img/${room.deckId}/${slide.h1920}`);
  const coming: Promise<T>[] = [];
  const pages: PdfPage[] = [];
  for (let i = 0; i < urls.length; i++) {
    for (const url of urls.slice(coming.length, i + AT_A_TIME)) {
      const picture = insist(studio, url);
      // A failure is seen when its turn comes, or not at all after an earlier one.
      picture.catch(() => {});
      coming.push(picture);
    }
    const picture = await (coming[i] as Promise<T>);
    // Let go of each picture once it is painted.
    delete coming[i];
    pages.push(await studio.paint(picture));
    onProgress(i + 1);
  }
  return pdfOf(room.title, pages);
}

/** PDF has no place for WebP, which is how the slides are kept, so each one is painted again. */
export function browserStudio(): Studio<HTMLImageElement> {
  const canvas = document.createElement('canvas');
  return {
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),

    async load(url) {
      const timeout = new AbortController();
      const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
      let address = '';
      try {
        const response = await fetch(url, { signal: timeout.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        address = URL.createObjectURL(await response.blob());
        const picture = new Image();
        picture.src = address;
        await picture.decode();
        return picture;
      } finally {
        clearTimeout(timer);
        URL.revokeObjectURL(address);
      }
    },

    async paint(picture) {
      const { naturalWidth: width, naturalHeight: height } = picture;
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('No 2d context');
      context.drawImage(picture, 0, 0);
      const jpeg = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('Canvas encoding failed'))),
          'image/jpeg',
          JPEG_QUALITY,
        );
      });
      return { jpeg, width, height };
    },
  };
}

export function pdfName(title: string): string {
  const name = title
    .replace(/[\\/:*?"<>|\p{Cc}\p{Cf}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    // Windows drops a dot at the end of a name.
    .replace(/^[\s.]+|[\s.]+$/g, '');
  return `${name || 'SlideZap'}.pdf`;
}
