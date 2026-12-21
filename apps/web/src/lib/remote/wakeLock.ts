/** Keeps the phone awake. Asked on the first touch and again whenever the tab comes back. */
export interface Sentinel {
  release(): Promise<void>;
  readonly released: boolean;
}

export interface WakeDeps {
  wakeLock?: { request(type: 'screen'): Promise<Sentinel> };
  document: EventTarget & { readonly visibilityState: string };
}

/** `unsupported`: the browser cannot do it. `denied`: it can, and said no (low battery, say). */
export type WakeProblem = 'unsupported' | 'denied';

/**
 * `onProblem` is called once for each kind of problem; `onHeld` whenever the lock is obtained,
 * so that a warning about an earlier refusal can go away.
 */
export function createWakeLock(
  { wakeLock, document }: WakeDeps,
  onProblem: (problem: WakeProblem) => void,
  onHeld: () => void = () => {},
) {
  let sentinel: Sentinel | null = null;
  let wanted = false;
  let asking = false;
  const warned = new Set<WakeProblem>();

  function warn(problem: WakeProblem) {
    if (warned.has(problem)) return;
    warned.add(problem);
    onProblem(problem);
  }

  async function acquire() {
    if (!wakeLock) return warn('unsupported');
    if (asking || (sentinel && !sentinel.released)) return;
    if (document.visibilityState !== 'visible') return;
    asking = true;
    try {
      sentinel = await wakeLock.request('screen');
      if (!wanted) await sentinel.release();
      else onHeld();
    } catch {
      // Refused, as with a low battery: the next touch or return asks again.
      if (wanted) warn('denied');
    } finally {
      asking = false;
    }
  }

  const back = () => {
    if (wanted && document.visibilityState === 'visible') void acquire();
  };
  document.addEventListener('visibilitychange', back);

  return {
    hold(): Promise<void> {
      wanted = true;
      return acquire();
    },
    release(): void {
      wanted = false;
      document.removeEventListener('visibilitychange', back);
      void sentinel?.release().catch(() => {});
      sentinel = null;
    },
  };
}
