/** Keeps the phone awake. Asked on the first touch and again whenever the tab comes back. */
export interface Sentinel {
  release(): Promise<void>;
  readonly released: boolean;
}

export interface WakeDeps {
  wakeLock?: { request(type: 'screen'): Promise<Sentinel> };
  document: EventTarget & { readonly visibilityState: string };
}

export function createWakeLock({ wakeLock, document }: WakeDeps, onUnsupported: () => void) {
  let sentinel: Sentinel | null = null;
  let wanted = false;
  let asking = false;
  let warned = false;

  function warn() {
    if (warned) return;
    warned = true;
    onUnsupported();
  }

  async function acquire() {
    if (!wakeLock) return warn();
    if (asking || (sentinel && !sentinel.released)) return;
    if (document.visibilityState !== 'visible') return;
    asking = true;
    try {
      sentinel = await wakeLock.request('screen');
      if (!wanted) await sentinel.release();
    } catch {
      // Refused, as with a low battery: the next touch or return asks again.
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
