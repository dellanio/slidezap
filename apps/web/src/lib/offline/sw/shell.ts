/**
 * What the service worker of the big screen does, with its storage and network handed in.
 *
 * With a network the page comes from the network, so a new build is never held back; files with a
 * hash in their name and slide images never change, so they come from the cache first. The whole
 * shell of a build is stored at once, or not at all.
 */
export interface Shell {
  /** Changes with the content of the build. */
  version: string;
  /** Every file the two pages of the big screen need, as paths. */
  files: readonly string[];
  /** A path the stored page must name, or it belongs to another build. */
  marker: string;
}

export interface Deps {
  caches: CacheStorage;
  fetch: typeof fetch;
}

export const SHELL_PREFIX = 'slidezap-shell-';
export const PAGE = '/screen';
export const PAGE_TIMEOUT_MS = 3000;
const IMMUTABLE = '/_app/immutable/';
const IMAGES = '/img/';

export type Strategy = 'page' | 'immutable' | 'image' | 'file';

/** `null` leaves the request to the browser, as for the API and every other page. */
export function strategyFor(
  request: { method: string; mode: string; url: string },
  origin: string,
  files: readonly string[],
): Strategy | null {
  if (request.method !== 'GET') return null;
  const url = new URL(request.url);
  if (url.origin !== origin) return null;
  const { pathname } = url;
  if (request.mode === 'navigate') {
    return pathname === PAGE || pathname.startsWith(`${PAGE}/`) ? 'page' : null;
  }
  if (pathname.startsWith(IMMUTABLE)) return 'immutable';
  if (pathname.startsWith(IMAGES)) return 'image';
  return files.includes(pathname) && url.search === '' ? 'file' : null;
}

export async function install(shell: Shell, { caches, fetch }: Deps): Promise<void> {
  const name = `${SHELL_PREFIX}${shell.version}`;
  const cache = await caches.open(name);

  async function get(path: string): Promise<Response> {
    // Hashed files may come from the HTTP cache; the others must be today's.
    const response = await fetch(path, {
      cache: path.startsWith(IMMUTABLE) ? 'default' : 'reload',
    });
    if (!response.ok) throw new Error(`${path} answered ${response.status}`);
    return response;
  }

  try {
    const page = await get(PAGE);
    const html = await page.text();
    if (!html.includes(shell.marker)) throw new Error('The page is from another build');
    // A new response: one that was redirected cannot answer a navigation.
    await cache.put(PAGE, new Response(html, { headers: page.headers }));
    await Promise.all(shell.files.map(async (path) => cache.put(path, await get(path))));
  } catch (error) {
    await caches.delete(name);
    throw error;
  }
}

/**
 * Keeps one older shell: a page opened with it may still ask for a file the new build no longer
 * has, and it is not reloaded in the middle of a talk.
 */
export async function removeOldShells(version: string, caches: CacheStorage): Promise<void> {
  const older = (await caches.keys()).filter(
    (name) => name.startsWith(SHELL_PREFIX) && name !== `${SHELL_PREFIX}${version}`,
  );
  await Promise.all(older.slice(0, -1).map((name) => caches.delete(name)));
}

/** The network first, briefly; the stored page when it fails or takes too long. */
export async function page(
  request: Request,
  version: string,
  { caches, fetch }: Deps,
  timeout = PAGE_TIMEOUT_MS,
): Promise<Response> {
  const network = fetch(request);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeout);
  });
  const quick = await Promise.race([network, slow]).catch(() => null);
  clearTimeout(timer);
  if (quick && quick.status < 500) return quick;

  const cache = await caches.open(`${SHELL_PREFIX}${version}`);
  const stored = await cache.match(PAGE, { ignoreVary: true });
  // Nothing stored: a late answer is still better than none.
  return stored ?? network;
}

export async function cacheFirst(request: Request, { caches, fetch }: Deps): Promise<Response> {
  return (await caches.match(request.url, { ignoreVary: true })) ?? fetch(request);
}

/** The stored copy at once, refreshed for next time: fonts and the icon have no hash. */
export async function staleWhileRevalidate(
  request: Request,
  version: string,
  { caches, fetch }: Deps,
): Promise<{ response: Promise<Response>; refreshed: Promise<void> }> {
  const cache = await caches.open(`${SHELL_PREFIX}${version}`);
  const stored = await cache.match(request.url, { ignoreVary: true });
  const network = fetch(request);
  const refreshed = network
    .then(async (response) => {
      if (response.ok) await cache.put(request.url, response.clone());
    })
    .catch(() => {});
  return { response: stored ? Promise.resolve(stored) : network, refreshed };
}
