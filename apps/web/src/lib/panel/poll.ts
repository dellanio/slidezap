/** Asks again every few seconds, only while the tab is visible and never twice at once. */
export interface Page {
  visibilityState: string;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export function startPolling(task: () => Promise<void>, interval: number, page: Page): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let stopped = false;

  async function tick(): Promise<void> {
    clearTimeout(timer);
    if (stopped || running || page.visibilityState !== 'visible') return;
    running = true;
    try {
      await task();
    } catch {
      // The next turn tries again.
    }
    running = false;
    if (!stopped) timer = setTimeout(tick, interval);
  }

  const onVisibility = () => void tick();
  page.addEventListener('visibilitychange', onVisibility);
  void tick();

  return () => {
    stopped = true;
    clearTimeout(timer);
    page.removeEventListener('visibilitychange', onVisibility);
  };
}
