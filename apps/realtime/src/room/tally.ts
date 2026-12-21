import type { ReactionKind } from '@slidezap/protocol';
import type { ReactionEntry, RoomStore } from './store.js';

const WINDOW_MS = 10_000;
/** Reactions and presence may sit in memory this long before they are written. */
const WRITE_AFTER_MS = 1_500;

/**
 * The stored numbers that are too frequent to write one by one: reactions are summed and the
 * highest head count of each 10 s window is kept, then both are written together.
 */
export class Tally {
  readonly #store: RoomStore;
  readonly #reactions = new Map<string, ReactionEntry>();
  readonly #presence = new Map<number, number>();
  #connected: number | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;

  constructor(store: RoomStore) {
    this.#store = store;
  }

  addReaction(slide: number, kind: ReactionKind, count: number, now: number): void {
    const bucket = Math.floor(now / WINDOW_MS);
    const key = `${bucket}:${slide}:${kind}`;
    const entry = this.#reactions.get(key);
    if (entry) entry.count += count;
    else this.#reactions.set(key, { bucket, slide, kind, count });
    this.#arm();
  }

  notePresence(connected: number, now: number): void {
    if (connected === this.#connected) return;
    this.#connected = connected;
    const bucket = Math.floor(now / WINDOW_MS);
    this.#presence.set(bucket, Math.max(connected, this.#presence.get(bucket) ?? 0));
    this.#arm();
  }

  flush(): void {
    this.#disarm();
    this.#store.addReactions([...this.#reactions.values()]);
    for (const [bucket, connected] of this.#presence) this.#store.putPresence(bucket, connected);
    this.#reactions.clear();
    this.#presence.clear();
  }

  reset(): void {
    this.#disarm();
    this.#reactions.clear();
    this.#presence.clear();
    this.#connected = null;
  }

  #arm(): void {
    this.#timer ??= setTimeout(() => this.flush(), WRITE_AFTER_MS);
  }

  #disarm(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
  }
}
