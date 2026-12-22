/* What this room has spent of the free tiers, told to the quota object in batches. */
import type { Usage } from '../quota/QuotaDO.js';
import type { RoomStore } from './store.js';

const REPORT_EVERY_MS = 60_000;
/** Counts may sit in memory this long before they are written. */
const SAVE_AFTER_MS = 1_500;

const none = (): Usage => ({ worker: 0, doRequests: 0, rowsWritten: 0 });

const sum = (a: Usage, b: Usage): Usage => ({
  worker: a.worker + b.worker,
  doRequests: a.doRequests + b.doRequests,
  rowsWritten: a.rowsWritten + b.rowsWritten,
});

/**
 * Nothing is reported without an event, and at most once a minute. What is not reported yet is
 * stored, so hibernation does not lose it.
 */
export class UsageMeter {
  /** Replaceable, so tests can watch the reports. */
  send: (usage: Usage) => Promise<void>;
  readonly #ctx: DurableObjectState;
  readonly #store: RoomStore;
  #fresh = none();
  #timer: ReturnType<typeof setTimeout> | null = null;

  constructor(ctx: DurableObjectState, store: RoomStore, send: (usage: Usage) => Promise<void>) {
    this.#ctx = ctx;
    this.#store = store;
    this.send = send;
  }

  /** Requests to the Worker: connections, polls of the fallback and images. */
  worker(count: number): void {
    this.#fresh.worker += count;
    this.#arm();
  }

  /** Requests to Durable Objects. */
  request(count = 1): void {
    this.#fresh.doRequests += count;
    this.#arm();
  }

  /** `now` reports without waiting for the minute, for the last word of a talk. */
  flush(now: number, force = false): void {
    this.#disarm();
    if (!this.#store.hasSchema()) return;
    const stored = this.#store.usage() ?? { pending: none(), reportedAt: 0 };
    // One more row for the write below.
    const rowsWritten = this.#store.takeRows() + 1;
    const pending = sum(sum(stored.pending, this.#fresh), { ...none(), rowsWritten });
    this.#fresh = none();

    if (!force && now - stored.reportedAt < REPORT_EVERY_MS) {
      this.#store.saveUsage({ pending, reportedAt: stored.reportedAt });
      return;
    }
    this.#store.saveUsage({ pending: none(), reportedAt: now });
    this.#ctx.waitUntil(this.#report(pending));
  }

  reset(): void {
    this.#disarm();
    this.#fresh = none();
    this.#store.takeRows();
  }

  /** A report that fails is kept for the next one. */
  async #report(usage: Usage): Promise<void> {
    try {
      await this.send(usage);
    } catch {
      const stored = this.#store.hasSchema() ? this.#store.usage() : null;
      if (stored) this.#store.saveUsage({ ...stored, pending: sum(stored.pending, usage) });
    }
  }

  #arm(): void {
    this.#timer ??= setTimeout(() => this.flush(Date.now()), SAVE_AFTER_MS);
  }

  #disarm(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
  }
}
