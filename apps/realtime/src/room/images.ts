/*
 * Experiment: the 1280 image of the current slide also goes to the audience over its socket, so
 * that a phone does not ask for it over HTTP. A binary frame is the 16 bytes of the image hash
 * followed by the WebP bytes. It is never more than a shortcut: when anything here fails the
 * room says nothing and the phone uses `/img/...`.
 */
import { viewFor, type RoomDeck, type RoomState } from '@slidezap/protocol';
import { isOpen, openSockets, sendBytes } from './sockets.js';
import type { RoomRecord } from './store.js';

const HASH_BYTES = 16;

export type LoadImage = (deckId: string, hash: string) => Promise<ArrayBuffer | null>;

export interface SlideSource {
  record(): RoomRecord | null;
  deck(): RoomDeck;
}

/**
 * The image the audience may see right now: that of the current slide, or null while it is
 * withheld. Read from the audience view, so this can never release more than the view does.
 */
export function visibleImage(state: RoomState, deck: RoomDeck): string | null {
  if (state.status !== 'live') return null;
  const view = viewFor('audience', state, deck);
  return view.slides.find((slide) => slide.n === view.slide)?.h1280 ?? null;
}

export function imageFrame(hash: string, data: ArrayBuffer): ArrayBuffer {
  const frame = new Uint8Array(HASH_BYTES + data.byteLength);
  for (let i = 0; i < HASH_BYTES; i += 1) {
    frame[i] = Number.parseInt(hash.slice(2 * i, 2 * i + 2), 16);
  }
  frame.set(new Uint8Array(data), HASH_BYTES);
  return frame.buffer;
}

/** These frames do not wait for the batch timer, and are not one of its turns. */
export class SlidePush {
  enabled: boolean;
  load: LoadImage;
  readonly #ctx: DurableObjectState;
  readonly #source: SlideSource;
  /** The only image kept in memory: the last one asked for. */
  #held: { hash: string; frame: Promise<ArrayBuffer | null> } | null = null;
  /** The image on its way to everyone. */
  #sending: string | null = null;
  #turn = 0;

  constructor(ctx: DurableObjectState, source: SlideSource, load: LoadImage, enabled: boolean) {
    this.#ctx = ctx;
    this.#source = source;
    this.load = load;
    this.enabled = enabled;
  }

  /** The audience has just been told of a change in what it sees. */
  async changed(): Promise<void> {
    const hash = this.#visible();
    if (!this.enabled || !hash || openSockets(this.#ctx, 'audience').length === 0) return;
    const turn = ++this.#turn;
    this.#sending = hash;
    const frame = await this.#frame(hash);
    // A later change sends its own.
    if (turn !== this.#turn) return;
    this.#sending = null;
    // The presenter may have paused or moved on while the image was being read.
    if (!frame || this.#visible() !== hash) return;
    for (const ws of openSockets(this.#ctx, 'audience')) sendBytes(ws, frame);
  }

  /** For a phone that has just connected, after its snapshot. */
  async greet(ws: WebSocket): Promise<void> {
    const hash = this.#visible();
    // What is on its way to everyone reaches this socket too.
    if (!this.enabled || !hash || hash === this.#sending) return;
    const frame = await this.#frame(hash);
    if (frame && this.#visible() === hash && isOpen(ws)) sendBytes(ws, frame);
  }

  reset(): void {
    this.#held = null;
    this.#sending = null;
    this.#turn += 1;
  }

  #visible(): string | null {
    const record = this.#source.record();
    return record ? visibleImage(record.state, this.#source.deck()) : null;
  }

  /** Read from the deck once, however many phones ask. */
  #frame(hash: string): Promise<ArrayBuffer | null> {
    if (this.#held?.hash === hash) return this.#held.frame;
    const deckId = this.#source.deck().deckId;
    const frame = this.#read(deckId, hash);
    this.#held = { hash, frame };
    return frame;
  }

  async #read(deckId: string, hash: string): Promise<ArrayBuffer | null> {
    try {
      const data = await this.load(deckId, hash);
      if (data) return imageFrame(hash, data);
    } catch {
      // Silence: the phones fetch it over HTTP.
    }
    // Not kept, so that the next one to ask tries again.
    if (this.#held?.hash === hash) this.#held = null;
    return null;
  }
}
