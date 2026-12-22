import { LIMITS, type ReactionKind } from '@slidezap/protocol';
import type { ReactionEntry, RoomStore } from './store.js';

/** Reactions and presence may sit in memory this long before they are written. */
const WRITE_AFTER_MS = 1_500;

/**
 * The stored numbers that are too frequent to write one by one: reactions are summed, and for
 * each 10 s window the highest head count and the latest one are kept, then all are written
 * together.
 */
export class Tally {
  readonly #store: RoomStore;
  readonly #reactions = new Map<string, ReactionEntry>();
  readonly #presence = new Map<number, { max: number; last: number }>();
  #connected: number | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;

  constructor(store: RoomStore) {
    this.#store = store;
  }

  addReaction(slide: number, kind: ReactionKind, count: number, now: number): void {
    const bucket = Math.floor(now / LIMITS.reportWindowMs);
    const key = `${bucket}:${slide}:${kind}`;
    const entry = this.#reactions.get(key);
    if (entry) entry.count += count;
    else this.#reactions.set(key, { bucket, slide, kind, count });
    this.#arm();
  }

  notePresence(connected: number, now: number): void {
    if (connected === this.#connected) return;
    this.#connected = connected;
    const bucket = Math.floor(now / LIMITS.reportWindowMs);
    const max = Math.max(connected, this.#presence.get(bucket)?.max ?? 0);
    this.#presence.set(bucket, { max, last: connected });
    this.#arm();
  }

  flush(): void {
    this.#disarm();
    this.#store.addReactions([...this.#reactions.values()]);
    for (const [bucket, { max, last }] of this.#presence) {
      this.#store.putPresence(bucket, max, last);
    }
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
