import { describe, expect, it, vi } from 'vitest';
import { TestCaches } from '../testCaches.ts';
import {
  cacheFirst,
  install,
  page,
  removeOldShells,
  SHELL_PREFIX,
  staleWhileRevalidate,
  strategyFor,
  type Deps,
  type Shell,
} from './shell.ts';

const origin = 'https://site.test';
const files = ['/_app/immutable/a.js', '/fonts/f.woff2'];
const shell: Shell = { version: 'v1', files, marker: '/_app/immutable/a.js' };
const HTML = '<script src="/_app/immutable/a.js"></script>';

function network(answer: (path: string) => Response | Promise<Response>) {
  return vi.fn((input: RequestInfo | URL) => {
    const url = input instanceof Request ? input.url : String(input);
    return Promise.resolve(answer(new URL(url, origin).pathname));
  }) as unknown as typeof fetch;
}
const offline = vi.fn(() => Promise.reject(new TypeError('offline'))) as unknown as typeof fetch;
const served = network((path) => new Response(path === '/screen' ? HTML : `body of ${path}`));

async function installed(fetch: typeof globalThis.fetch = served) {
  const caches = new TestCaches();
  await install(shell, { caches: caches.storage, fetch });
  return caches;
}
const request = (path: string) => new Request(`${origin}${path}`);
const deps = (caches: TestCaches, fetch: typeof globalThis.fetch): Deps => ({
  caches: caches.storage,
  fetch,
});

describe('which requests the worker answers', () => {
  const of = (path: string, mode = 'cors', method = 'GET') =>
    strategyFor({ method, mode, url: new URL(path, origin).href }, origin, files);

  it('answers the pages of the big screen and their files', () => {
    expect(of('/screen', 'navigate')).toBe('page');
    expect(of('/screen/ABCD', 'navigate')).toBe('page');
    expect(of('/_app/immutable/a.js')).toBe('immutable');
    expect(of('/img/deck/hash', 'no-cors')).toBe('image');
    expect(of('/fonts/f.woff2')).toBe('file');
  });

  it('leaves the API, the sockets, other pages and other sites alone', () => {
    for (const path of ['/api/pair', '/api/j/ABCD/state', '/ws/ABCD/screen', '/favicon.ico']) {
      expect(of(path), path).toBeNull();
    }
    expect(of('/app', 'navigate')).toBeNull();
    expect(of('/screening', 'navigate')).toBeNull();
    expect(of('https://other.test/img/a/b')).toBeNull();
    expect(of('/img/deck/hash', 'cors', 'POST')).toBeNull();
  });
});

describe('install', () => {
  it('stores the page and every file of one build', async () => {
    const caches = await installed();
    const keys = await (await caches.open(`${SHELL_PREFIX}v1`)).keys();
    expect(keys.map((each) => new URL(each.url).pathname).sort()).toEqual(
      ['/screen', ...files].sort(),
    );
  });

  it('stores nothing when a file is missing', async () => {
    const caches = new TestCaches();
    const fetch = network((path) =>
      path === '/fonts/f.woff2' ? new Response('', { status: 404 }) : new Response(HTML),
    );
    await expect(install(shell, deps(caches, fetch))).rejects.toThrow('404');
    expect(await caches.keys()).toEqual([]);
  });

  it('refuses a page of another build', async () => {
    const caches = new TestCaches();
    const fetch = network(() => new Response('<script src="/_app/immutable/b.js">'));
    await expect(install(shell, deps(caches, fetch))).rejects.toThrow('another build');
  });
});

describe('the page', () => {
  it('comes from the network, so a new build is never held back', async () => {
    const caches = await installed();
    const fetch = network(() => new Response('new build'));
    const response = await page(request('/screen/ABCD'), 'v1', deps(caches, fetch));
    expect(await response.text()).toBe('new build');
  });

  it.each([
    ['without a network', offline],
    ['when the server fails', network(() => new Response('', { status: 503 }))],
    ['when the network hangs', network(() => new Promise<Response>(() => {}))],
  ])('is the stored one %s', async (_, fetch) => {
    const caches = await installed();
    const response = await page(request('/screen/ABCD'), 'v1', deps(caches, fetch), 20);
    expect(await response.text()).toBe(HTML);
  });

  it('waits for a slow answer when nothing is stored', async () => {
    const fetch = network(
      () => new Promise<Response>((resolve) => setTimeout(() => resolve(new Response('late')), 30)),
    );
    const response = await page(request('/screen'), 'v1', deps(new TestCaches(), fetch), 5);
    expect(await response.text()).toBe('late');
  });
});

describe('the other files', () => {
  it('serves hashed files from storage, of this build or the one before', async () => {
    const caches = await installed();
    await install({ ...shell, version: 'v2' }, deps(caches, served));
    await removeOldShells('v2', caches.storage);
    const response = await cacheFirst(request('/_app/immutable/a.js'), deps(caches, offline));
    expect(await response.text()).toBe('body of /_app/immutable/a.js');
  });

  it('asks the network for what is not stored', async () => {
    const response = await cacheFirst(request('/img/d/x'), deps(new TestCaches(), served));
    expect(await response.text()).toBe('body of /img/d/x');
  });

  it('serves fonts at once and refreshes them for next time', async () => {
    const caches = await installed();
    const newer = network(() => new Response('newer'));
    const first = await staleWhileRevalidate(request('/fonts/f.woff2'), 'v1', deps(caches, newer));
    expect(await (await first.response).text()).toBe('body of /fonts/f.woff2');
    await first.refreshed;
    const next = await staleWhileRevalidate(request('/fonts/f.woff2'), 'v1', deps(caches, offline));
    expect(await (await next.response).text()).toBe('newer');
    await next.refreshed;
  });

  it('keeps the current build and one before it', async () => {
    const caches = new TestCaches();
    for (const name of ['1', '2', '3'].map((v) => `${SHELL_PREFIX}${v}`)) await caches.open(name);
    await caches.open('slidezap-stage-d');
    await removeOldShells('3', caches.storage);
    expect(await caches.keys()).toEqual([
      `${SHELL_PREFIX}2`,
      `${SHELL_PREFIX}3`,
      'slidezap-stage-d',
    ]);
  });
});
