/** Keeps one deck on the device and says how far it got. */
import { keepSlides, type SlideStore } from './keeper.ts';

export interface OfflineStatus {
  /** `ready` only when the page and every slide are on the device. */
  phase: 'saving' | 'ready' | 'noSpace' | 'blocked';
  stored: number;
  total: number;
}

export interface DeckKeeperOptions {
  store: SlideStore;
  urls: readonly string[];
  current(): number;
  /** Resolves to true once this page can be reloaded without a network. */
  shell(): Promise<boolean>;
  onStatus(status: OfflineStatus): void;
}

/** After downloads that failed with the network. A reconnection tries at once. */
export const LATER_MS = 15_000;

export function createDeckKeeper(options: DeckKeeperOptions) {
  const controller = new AbortController();
  const total = options.urls.length;
  let status: OfflineStatus = { phase: 'saving', stored: 0, total };
  let running = false;
  let again: ReturnType<typeof setTimeout> | undefined;

  function report(phase: OfflineStatus['phase'], stored: number): void {
    if (controller.signal.aborted) return;
    status = { phase, stored, total };
    options.onStatus(status);
  }

  async function run(): Promise<void> {
    // A full disk stays full: trying again would only take the warning down for a moment.
    const settled = status.phase === 'ready' || status.phase === 'noSpace';
    if (running || controller.signal.aborted || settled) return;
    running = true;
    clearTimeout(again);
    const [kept, shell] = await Promise.all([
      keepSlides({
        store: options.store,
        urls: options.urls,
        current: options.current,
        signal: controller.signal,
        // A later round starts from zero, but what was stored stays stored.
        onProgress: (stored) => report('saving', Math.max(stored, status.stored)),
      }),
      options.shell(),
    ]);
    running = false;
    if (controller.signal.aborted) return;
    if (kept.problem === 'noSpace' || kept.problem === 'blocked') {
      report(kept.problem, kept.stored);
    } else if (kept.stored < total) {
      report('saving', kept.stored);
      again = setTimeout(() => void run(), LATER_MS);
    } else {
      report(shell ? 'ready' : 'blocked', kept.stored);
    }
  }

  report('saving', 0);
  void run();

  return {
    retry: () => void run(),
    stop() {
      controller.abort();
      clearTimeout(again);
    },
  };
}
