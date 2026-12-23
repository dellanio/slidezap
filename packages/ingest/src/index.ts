/**
 * Reads a PDF in the presenter's browser. The file never leaves the computer: only the rendered
 * images, the text and the links of the slides do. pdf.js is reached through a dynamic import
 * alone, so that pages which merely import this module do not download it.
 */
import { preflight } from './preflight.js';
import type {
  AssetOptions,
  IngestResult,
  InspectResult,
  ReadOptions,
  WordsOptions,
  WordsResult,
} from './types.js';

export type * from './types.js';
export { fingerprint } from './fingerprint.js';

/** Refuses what cannot become a deck before anything is rendered. */
export async function inspectPdf(file: Blob, options: AssetOptions = {}): Promise<InspectResult> {
  const refused = await preflight(file);
  if (refused) return { ok: false, reason: refused };
  const { inspect } = await import('./reader.js');
  return inspect(file, options);
}

/**
 * Renders every page to WebP and collects titles and links. Refusals come back in the result;
 * the promise only rejects when pdf.js itself cannot be loaded.
 */
export async function readPdf(file: Blob, options: ReadOptions = {}): Promise<IngestResult> {
  if (options.signal?.aborted) return { ok: false, reason: 'aborted' };
  const refused = await preflight(file);
  if (refused) return { ok: false, reason: refused };
  const { read } = await import('./reader.js');
  return read(file, options);
}

/** Reads the words again, without rendering anything. Refusals come back in the result. */
export async function readPdfWords(file: Blob, options: WordsOptions = {}): Promise<WordsResult> {
  if (options.signal?.aborted) return { ok: false, reason: 'aborted' };
  const refused = await preflight(file);
  if (refused) return { ok: false, reason: refused };
  const { readWords } = await import('./reader.js');
  return readWords(file, options);
}
