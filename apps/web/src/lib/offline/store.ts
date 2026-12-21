/* The slides of one deck in Cache Storage, where the service worker of the big screen finds them. */
import type { SlideStore } from './keeper.ts';

export const STAGE_PREFIX = 'slidezap-stage-';
const DOWNLOAD_TIMEOUT_MS = 30_000;

export function stageCache(deckId: string): string {
  return `${STAGE_PREFIX}${deckId}`;
}

/** `storage` is missing outside a secure context. */
export function slideStore(
  deckId: string,
  storage: CacheStorage | undefined = globalThis.caches,
  download: typeof fetch = (input, init) => fetch(input, init),
): SlideStore {
  const open = () => {
    if (!storage) throw new DOMException('No Cache Storage', 'SecurityError');
    return storage.open(stageCache(deckId));
  };
  return {
    async has(url) {
      return (await (await open()).match(url, { ignoreVary: true })) !== undefined;
    },
    async save(url, signal) {
      // Stopped means the cache may just have been erased: it must not come back.
      if (signal.aborted) throw new DOMException('Stopped', 'AbortError');
      const cache = await open();
      const timeout = new AbortController();
      const abort = () => timeout.abort();
      const timer = setTimeout(abort, DOWNLOAD_TIMEOUT_MS);
      signal.addEventListener('abort', abort);
      try {
        const response = await download(url, { signal: timeout.signal });
        // A captive portal answers 200 with its own page: that must not be kept as a slide.
        const type = response.headers.get('content-type') ?? '';
        if (!response.ok || !type.startsWith('image/')) throw new Error(`No image at ${url}`);
        await cache.put(url, response);
      } finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
      }
    },
  };
}
