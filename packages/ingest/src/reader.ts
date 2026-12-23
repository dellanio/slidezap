import { LIMITS, type ImageSize } from '@slidezap/protocol';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { encodeDeck, type RenderedPage } from './budget.js';
import { createWebpEncoder, fitLongSide, type WebpEncoder } from './canvas.js';
import { openDocument } from './document.js';
import { sha256Hex } from './fingerprint.js';
import { linksFromPage, numberLinks, type FoundLink } from './linksFromPage.js';
import { readingOf } from './phone/index.js';
import { readParts, type PageParts } from './phone/page.js';
import { clip, titleFromRuns, type TextRun } from './text.js';
import type {
  AssetOptions,
  IngestResult,
  InspectResult,
  ReadOptions,
  SlideBlob,
  SlideMeta,
  WordsOptions,
  WordsResult,
} from './types.js';

const LARGE: ImageSize = 1920;

export async function inspect(file: Blob, options: AssetOptions): Promise<InspectResult> {
  const opened = await openDocument(file, options);
  if (!opened.ok) {
    // Without a signal there is nothing to abort.
    return { ok: false, reason: opened.reason === 'aborted' ? 'corrupt' : opened.reason };
  }
  const pages = opened.pdf.numPages;
  await opened.close();
  return { ok: true, pages };
}

function viewportSize(page: PDFPageProxy) {
  const { width, height } = page.getViewport({ scale: 1 });
  return { natural: width, ...fitLongSide(width, height, LARGE) };
}

/** Titles, proportions, links and words of every page. Nothing is rendered here. */
export async function readPages(
  pdf: PDFDocumentProxy,
  options: Pick<ReadOptions, 'signal' | 'fallbackTitle'>,
) {
  const fallback = options.fallbackTitle ?? ((n: number) => `Slide ${n}`);
  const slides: SlideMeta[] = [];
  const links: FoundLink[] = [];
  const parts: PageParts[] = [];
  for (let n = 1; n <= pdf.numPages && !options.signal?.aborted; n++) {
    const page = await pdf.getPage(n);
    const content = await page.getTextContent();
    const runs: TextRun[] = content.items.filter((item) => 'str' in item);
    const { width: w, height: h } = viewportSize(page);
    const title = titleFromRuns(runs) ?? clip(fallback(n), LIMITS.slideTitle);
    slides.push({ n, title, w, h });
    links.push(...linksFromPage(n, await page.getAnnotations(), runs));
    parts.push(await readParts(n, page, runs));
    // The pictures of a page are only needed again when it is drawn.
    page.cleanup();
  }
  return { slides, links: numberLinks(links), phone: readingOf(parts) };
}

/** Renders pages one at a time into a single canvas, so memory does not grow with the deck. */
function pageRenderer(pdf: PDFDocumentProxy, encoder: WebpEncoder, signal?: AbortSignal) {
  const canvas = document.createElement('canvas');
  let task: RenderTask | undefined;
  const cancel = () => task?.cancel();
  signal?.addEventListener('abort', cancel);

  return {
    async renderPage(n: number): Promise<RenderedPage> {
      const page = await pdf.getPage(n);
      const { natural, width, height } = viewportSize(page);
      canvas.width = width;
      canvas.height = height;
      // The print intent does not wait for animation frames, which stop in a background tab.
      task = page.render({
        canvas,
        viewport: page.getViewport({ scale: width / natural }),
        intent: 'print',
      });
      await task.promise;
      page.cleanup();
      return {
        encode(size, quality) {
          const target = size === LARGE ? { width, height } : fitLongSide(width, height, size);
          return encoder(canvas, target.width, target.height, quality);
        },
      };
    },
    dispose() {
      signal?.removeEventListener('abort', cancel);
      canvas.width = canvas.height = 0;
    },
  };
}

/** Only the words and the colours, for a presentation whose images were already sent. */
export async function readWords(file: Blob, options: WordsOptions): Promise<WordsResult> {
  const opened = await openDocument(file, options);
  if (!opened.ok) return { ok: false, reason: opened.reason };
  try {
    const { slides, phone } = await readPages(opened.pdf, options);
    if (options.signal?.aborted) return { ok: false, reason: 'aborted' };
    return { ok: true, slides, phone };
  } catch {
    return { ok: false, reason: options.signal?.aborted ? 'aborted' : 'corrupt' };
  } finally {
    await opened.close();
  }
}

export async function read(file: Blob, options: ReadOptions): Promise<IngestResult> {
  const opened = await openDocument(file, options);
  if (!opened.ok) return { ok: false, reason: opened.reason };
  const { pdf, close } = opened;
  const { signal } = options;
  let renderer: ReturnType<typeof pageRenderer> | undefined;

  try {
    const encoder = await createWebpEncoder();
    if (!encoder) return { ok: false, reason: 'no_webp' };

    const { slides, links, phone } = await readPages(pdf, options);
    renderer = pageRenderer(pdf, encoder, signal);
    const encoded = await encodeDeck({
      pages: pdf.numPages,
      renderPage: renderer.renderPage,
      quality: options.quality,
      signal,
      onProgress: options.onProgress,
    });
    if (!encoded.ok) return encoded;

    const images: SlideBlob[] = [];
    for (const image of encoded.images) {
      images.push({ ...image, sha256: await sha256Hex(image.blob) });
    }
    return { ok: true, slides, links, phone, images, quality: encoded.quality };
  } catch {
    // A page that fails to parse or to draw; an abort also surfaces as a rejection.
    return { ok: false, reason: signal?.aborted ? 'aborted' : 'corrupt' };
  } finally {
    renderer?.dispose();
    await close();
  }
}
