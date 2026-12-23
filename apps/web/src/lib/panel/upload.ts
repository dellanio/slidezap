/**
 * Sending a PDF's images and links to a deck: the queue with its retries, and the job that goes
 * from the chosen file to a finished presentation. No DOM and no framework, so that it can be
 * tested; the browser pieces come in as dependencies.
 */
import { LIMITS, type Deck, type DeckLink, type ImageSize } from '@slidezap/protocol';
import type { IngestFailure, IngestResult, InspectResult, ReadOptions } from '@slidezap/ingest';
import { ApiError, type Api } from '../api/client.ts';
import { ReadProgress } from './progress.ts';
import { withReading } from './phoneChoice.ts';
import { forgetDeck, deckOfFile, matchFile, rememberUpload, type Store } from './resume.ts';
import { titleFromFileName } from './title.ts';

type Prepared = Extract<IngestResult, { ok: true }>;
type Image = Prepared['images'][number];

export const CONCURRENCY = 3;
export const ATTEMPTS = 3;

/** Waits, unless the upload is cancelled first. */
export type Wait = (ms: number, signal: AbortSignal) => Promise<void>;

const sleep: Wait = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal.addEventListener('abort', stop, { once: true });
  });

/** Only failures that another try could fix: the network, or the server having a bad moment. */
export function isRetryable(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  return ['unavailable', 'internal', 'rate_limited'].includes(error.code);
}

export interface QueueOptions {
  concurrency?: number;
  attempts?: number;
  wait?: Wait;
  onProgress?: (done: number, total: number) => void;
}

const key = (n: number, size: ImageSize) => `${n}:${size}`;

/**
 * Sends images a few at a time, each with a few tries. What was sent stays marked, so running it
 * again after a failure only sends what is left.
 */
export class UploadQueue {
  readonly #images: readonly Image[];
  readonly #send: (image: Image, signal: AbortSignal) => Promise<unknown>;
  readonly #options: QueueOptions;
  readonly #done = new Set<string>();

  constructor(
    images: readonly Image[],
    send: (image: Image, signal: AbortSignal) => Promise<unknown>,
    options: QueueOptions = {},
  ) {
    this.#images = images;
    this.#send = send;
    this.#options = options;
  }

  get total(): number {
    return this.#images.length;
  }

  get done(): number {
    return this.#done.size;
  }

  /** Marks what the server already holds. */
  skip(present: readonly (readonly [n: number, size: ImageSize])[]): void {
    const stored = new Set(present.map(([n, size]) => key(n, size)));
    for (const { n, size } of this.#images) {
      if (stored.has(key(n, size))) this.#done.add(key(n, size));
    }
  }

  reset(): void {
    this.#done.clear();
  }

  async run(signal?: AbortSignal): Promise<void> {
    const { concurrency = CONCURRENCY, attempts = ATTEMPTS, wait = sleep } = this.#options;
    const stop = new AbortController();
    const follow = () => stop.abort(signal?.reason);
    if (signal?.aborted) follow();
    signal?.addEventListener('abort', follow, { once: true });

    const pending = this.#images.filter(({ n, size }) => !this.#done.has(key(n, size)));
    const report = () => this.#options.onProgress?.(this.done, this.total);
    report();

    let failure: { error: unknown } | null = null;
    const worker = async () => {
      for (let image = pending.shift(); image && !stop.signal.aborted; image = pending.shift()) {
        for (let attempt = 1; ; attempt++) {
          try {
            await this.#send(image, stop.signal);
            break;
          } catch (error) {
            if (stop.signal.aborted) return;
            if (attempt >= attempts || !isRetryable(error)) {
              failure ??= { error };
              stop.abort();
              return;
            }
            try {
              await wait(attempt * 1000, stop.signal);
            } catch {
              return;
            }
          }
        }
        this.#done.add(key(image.n, image.size));
        report();
      }
    };

    try {
      await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, worker));
    } finally {
      signal?.removeEventListener('abort', follow);
    }
    signal?.throwIfAborted();
    if (failure) throw (failure as { error: unknown }).error;
  }
}

export interface Ingest {
  inspectPdf(file: Blob, options?: { assetsBaseUrl?: string }): Promise<InspectResult>;
  readPdf(file: Blob, options?: ReadOptions): Promise<IngestResult>;
  fingerprint(file: Blob): Promise<string>;
}

export type UploadApi = Pick<
  Api,
  | 'createDeck'
  | 'deleteDeck'
  | 'listImages'
  | 'putImage'
  | 'getDeck'
  | 'patchDeck'
  | 'finishDeck'
  | 'getPhone'
  | 'putPhone'
>;

export interface UploadDeps {
  api: UploadApi;
  ingest: Ingest;
  store: Store;
  assetsBaseUrl?: string;
  fallbackTitle: (n: number) => string;
  defaultTitle: () => string;
  /** The audience may take the slides of a new presentation away. */
  download: boolean;
  wait?: Wait;
}

export type UploadState =
  | { phase: 'checking'; fraction: number }
  | { phase: 'reading'; done: number; total: number; adjusting: boolean; fraction: number }
  | { phase: 'creating'; fraction: number }
  | { phase: 'sending'; done: number; total: number; fraction: number }
  | { phase: 'finishing'; fraction: number }
  | { phase: 'refused'; reason: IngestFailure }
  /** Not the file of the first upload: waits for `confirmDifferent`. */
  | { phase: 'different' }
  | { phase: 'wrong_pages'; file: number; deck: number }
  | { phase: 'failed'; error: unknown }
  /** `readable`: some slide can be drawn for the phones. */
  | { phase: 'done'; deckId: string; readable: boolean }
  | { phase: 'cancelled' };

/** Where each phase sits on the bar, which must never go backwards. */
const READING_SHARE = 0.5;
const SENDING_SHARE = 0.48;

export class UploadJob {
  readonly #deps: UploadDeps;
  readonly #file: File;
  readonly #listener: (state: UploadState) => void;
  readonly #controller = new AbortController();
  #decks: readonly Deck[];
  #target: Deck | null;
  #fingerprint = '';
  #prepared: Prepared | null = null;
  #queue: UploadQueue | null = null;
  /** A deck made by this job: cancelling takes it away again. */
  #created: string | null = null;
  /** Whether the images already stored came from this very file. */
  #resume = false;

  /**
   * @param decks the presentations of the account, to find the one a file was being sent to
   * @param target the presentation being completed, or null for a new one
   */
  constructor(
    deps: UploadDeps,
    file: File,
    decks: readonly Deck[],
    target: Deck | null,
    listener: (state: UploadState) => void,
  ) {
    this.#deps = deps;
    this.#file = file;
    this.#decks = decks;
    this.#target = target;
    this.#listener = listener;
  }

  get #signal(): AbortSignal {
    return this.#controller.signal;
  }

  #emit(state: UploadState): void {
    if (!this.#signal.aborted || state.phase === 'cancelled') this.#listener(state);
  }

  async start(): Promise<void> {
    await this.#guard(async () => {
      this.#emit({ phase: 'checking', fraction: 0 });
      const { ingest, store, assetsBaseUrl } = this.#deps;
      const inspected = await ingest.inspectPdf(this.#file, { assetsBaseUrl });
      if (!inspected.ok) return this.#emit({ phase: 'refused', reason: inspected.reason });
      this.#fingerprint = await ingest.fingerprint(this.#file);

      if (!this.#target) {
        // The same file again, after an upload that did not finish: carry that one on.
        const known = deckOfFile(store, this.#fingerprint);
        this.#target =
          this.#decks.find((deck) => deck.id === known && deck.imagesState !== 'ready') ?? null;
      }
      if (this.#target) {
        if (inspected.pages !== this.#target.slideCount) {
          return this.#emit({
            phase: 'wrong_pages',
            file: inspected.pages,
            deck: this.#target.slideCount,
          });
        }
        const match = matchFile(store, this.#fingerprint, this.#target.id);
        if (match === 'different') return this.#emit({ phase: 'different' });
        this.#resume = match === 'same';
      }
      await this.#read();
    });
  }

  /** The presenter chose to replace the images with those of another file. */
  async confirmDifferent(): Promise<void> {
    await this.#guard(() => this.#read());
  }

  /** After a failure: nothing already read or sent is done again. */
  async retry(): Promise<void> {
    await this.#guard(() => (this.#prepared ? this.#send() : this.start()));
  }

  async cancel(): Promise<void> {
    this.#controller.abort();
    this.#emit({ phase: 'cancelled' });
    await this.#discard();
  }

  async #discard(): Promise<void> {
    const created = this.#created;
    if (!created) return;
    this.#created = null;
    forgetDeck(this.#deps.store, created);
    await this.#deps.api.deleteDeck(created).catch(() => {});
  }

  async #guard(step: () => Promise<void>): Promise<void> {
    try {
      await step();
    } catch (error) {
      if (!this.#signal.aborted) this.#emit({ phase: 'failed', error });
    }
  }

  async #read(): Promise<void> {
    const { ingest, assetsBaseUrl, fallbackTitle } = this.#deps;
    const progress = new ReadProgress();
    const result = await ingest.readPdf(this.#file, {
      assetsBaseUrl,
      fallbackTitle,
      signal: this.#signal,
      onProgress: (done, total) => {
        const { adjusting, share } = progress.update(done, total);
        const fraction = share * READING_SHARE;
        this.#emit({ phase: 'reading', done, total, adjusting, fraction });
      },
    });
    if (this.#signal.aborted) return;
    if (!result.ok) return this.#emit({ phase: 'refused', reason: result.reason });
    this.#prepared = result;
    await this.#send();
  }

  async #deckId(prepared: Prepared): Promise<string> {
    const { api, store, defaultTitle, download } = this.#deps;
    if (this.#target) return this.#target.id;

    this.#emit({ phase: 'creating', fraction: READING_SHARE });
    const { deck } = await api.createDeck({
      title: titleFromFileName(this.#file.name, defaultTitle()),
      slideCount: prepared.slides.length,
      download,
    });
    this.#target = deck;
    this.#created = deck.id;
    this.#resume = true;
    rememberUpload(store, this.#fingerprint, deck.id);
    if (this.#signal.aborted) await this.#discard();
    return deck.id;
  }

  async #send(): Promise<void> {
    const prepared = this.#prepared;
    if (!prepared) return;
    const { api, store, wait } = this.#deps;
    const deckId = await this.#deckId(prepared);
    if (this.#signal.aborted) return;

    if (!this.#queue) {
      const present = (await api.listImages(deckId)).present;
      this.#queue = new UploadQueue(
        prepared.images,
        (image, signal) => api.putImage(deckId, image, signal),
        {
          wait,
          onProgress: (done, total) => {
            const fraction = READING_SHARE + (done / total) * SENDING_SHARE;
            this.#emit({ phase: 'sending', done, total, fraction });
          },
        },
      );
      if (this.#resume) this.#queue.skip(present);
      else {
        forgetDeck(store, deckId);
        // With nothing stored, all that will be there comes from this file.
        if (present.length === 0) rememberUpload(store, this.#fingerprint, deckId);
      }
    }
    await this.#queue.run(this.#signal);

    this.#emit({ phase: 'finishing', fraction: READING_SHARE + SENDING_SHARE });
    await this.#addLinks(deckId, prepared);
    const readable = await this.#addPhone(deckId, prepared);
    try {
      await api.finishDeck(deckId, prepared.slides);
    } catch (error) {
      // Something counted as sent is not there: the next try sends everything.
      if (error instanceof ApiError && error.code === 'images_missing') this.#queue.reset();
      throw error;
    }
    if (this.#signal.aborted) return;
    rememberUpload(store, this.#fingerprint, deckId);
    this.#created = null;
    this.#emit({ phase: 'done', deckId, readable });
  }

  /** Only into a deck without links: what the presenter already reviewed stays as it is. */
  async #addLinks(deckId: string, prepared: Prepared): Promise<void> {
    const links: DeckLink[] = prepared.links
      .filter((link) => link.slide <= prepared.slides.length)
      .slice(0, LIMITS.linksPerDeck);
    if (links.length === 0) return;
    const current = await this.#deps.api.getDeck(deckId);
    if (current.links.length > 0) return;
    await this.#deps.api.patchDeck(deckId, { rev: current.deck.rev, links });
  }

  /**
   * The words of the slides. The phones go on showing the pictures until the presenter chooses a
   * layout, so failing here does not stop the upload: the same file can be read again later.
   */
  async #addPhone(deckId: string, prepared: Prepared): Promise<boolean> {
    try {
      const { phone, rev } = await this.#deps.api.getPhone(deckId);
      const next = withReading(phone, prepared.phone, { sameFile: this.#resume });
      await this.#deps.api.putPhone(deckId, { rev, ...next });
      return next.slides.length > 0;
    } catch {
      return false;
    }
  }
}
