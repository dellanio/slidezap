import { LIMITS } from '@slidezap/protocol';

const REACTION_WINDOW_MS = 10_000;
/** Reactions closer together than this share one entry. */
const MERGE_MS = 500;

/** Short-lived facts that only feed limits and live metrics: losing them costs nothing. */
export class Activity {
  /** Devices on the HTTP fallback and when each one last called. */
  readonly #http = new Map<string, number>();
  #reactions: { at: number; count: number }[] = [];
  #decay: ReturnType<typeof setTimeout> | null = null;

  /** False when this would be one device too many on the HTTP fallback. */
  admit(pid: string, now: number): boolean {
    this.#pruneHttp(now);
    if (!this.#http.has(pid) && this.#http.size >= LIMITS.httpFallbackPerRoom) return false;
    this.#http.set(pid, now);
    return true;
  }

  httpDevices(now: number): Iterable<string> {
    this.#pruneHttp(now);
    return this.#http.keys();
  }

  addReactions(count: number, now: number): void {
    const last = this.#reactions.at(-1);
    if (last && now - last.at < MERGE_MS) last.count += count;
    else this.#reactions.push({ at: now, count });
    this.#pruneReactions(now);
  }

  reactions10s(now: number): number {
    this.#pruneReactions(now);
    return this.#reactions.reduce((total, entry) => total + entry.count, 0);
  }

  /** Calls back when reactions age out of the window. Only one timer exists at a time. */
  watchDecay(onDecay: () => void): void {
    const oldest = this.#reactions[0];
    if (this.#decay !== null || !oldest) return;
    this.#decay = setTimeout(
      () => {
        this.#decay = null;
        this.#pruneReactions(Date.now());
        onDecay();
        this.watchDecay(onDecay);
      },
      Math.max(MERGE_MS, oldest.at + REACTION_WINDOW_MS - Date.now()),
    );
  }

  forgetReactions(): void {
    if (this.#decay !== null) clearTimeout(this.#decay);
    this.#decay = null;
    this.#reactions = [];
  }

  reset(): void {
    this.forgetReactions();
    this.#http.clear();
  }

  #pruneHttp(now: number): void {
    for (const [pid, seen] of this.#http) {
      if (now - seen >= LIMITS.httpFallbackWindowMs) this.#http.delete(pid);
    }
  }

  #pruneReactions(now: number): void {
    while (this.#reactions[0] && now - this.#reactions[0].at >= REACTION_WINDOW_MS) {
      this.#reactions.shift();
    }
  }
}
