/** The only module that touches `getDocument`. Loaded on demand, never by the package index. */
import { LIMITS } from '@slidezap/protocol';
import {
  GlobalWorkerOptions,
  VerbosityLevel,
  getDocument,
  type PDFDocumentProxy,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { AssetOptions, InspectFailure } from './types.js';

export type Opened =
  | { ok: true; pdf: PDFDocumentProxy; close: () => Promise<void> }
  | { ok: false; reason: InspectFailure | 'aborted' };

function useBundledWorker() {
  // Outside a browser pdf.js finds its own worker.
  if (typeof window === 'undefined' || GlobalWorkerOptions.workerSrc) return;
  GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
    import.meta.url,
  ).href;
}

function assetUrls(base: string | undefined) {
  if (!base) return {};
  const folder = base.endsWith('/') ? base : `${base}/`;
  return {
    cMapUrl: `${folder}cmaps/`,
    standardFontDataUrl: `${folder}standard_fonts/`,
    wasmUrl: `${folder}wasm/`,
    iccUrl: `${folder}iccs/`,
  };
}

/**
 * Opens a file that already passed `preflight`. pdf.js 6 no longer evaluates code taken from the
 * document, so there is no `isEvalSupported` switch to turn off.
 */
export async function openDocument(
  file: Blob,
  options: AssetOptions & { signal?: AbortSignal },
): Promise<Opened> {
  useBundledWorker();
  const task = getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    verbosity: VerbosityLevel.ERRORS,
    enableXfa: false,
    disableWorkerRendering: true,
    ...assetUrls(options.assetsBaseUrl),
  });
  const close = () => task.destroy();
  const stop = () => void close();
  options.signal?.addEventListener('abort', stop, { once: true });

  try {
    if (options.signal?.aborted) throw new Error('Aborted');
    const pdf = await task.promise;
    if (pdf.numPages > LIMITS.slidesPerDeck) {
      await close();
      return { ok: false, reason: 'too_many_pages' };
    }
    // A broken page tree only shows when a page is asked for.
    await pdf.getPage(1);
    return { ok: true, pdf, close };
  } catch (error) {
    await close();
    if (options.signal?.aborted) return { ok: false, reason: 'aborted' };
    const { name, message } = error as Error;
    if (name === 'PasswordException') return { ok: false, reason: 'password' };
    // The worker script could not be loaded: that says nothing about the file.
    if (message.startsWith('Setting up fake worker failed')) throw error;
    return { ok: false, reason: 'corrupt' };
  } finally {
    options.signal?.removeEventListener('abort', stop);
  }
}
