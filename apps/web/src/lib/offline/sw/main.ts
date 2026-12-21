/*
 * Entry of the service worker of the big screen, built into `screen-sw.js` by
 * `scripts/postbuild.mjs`, which also fills in the list of files.
 */
import {
  cacheFirst,
  install,
  page,
  removeOldShells,
  staleWhileRevalidate,
  strategyFor,
  type Deps,
  type Shell,
} from './shell.ts';

declare const __SCREEN_SHELL__: Shell;

/** The part of the worker scope used here: the DOM types have no service worker. */
interface ExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}
interface FetchEvent extends ExtendableEvent {
  readonly request: Request;
  respondWith(response: Promise<Response>): void;
}
interface WorkerScope {
  readonly location: { readonly origin: string };
  readonly clients: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install' | 'activate', listener: (event: ExtendableEvent) => void): void;
  addEventListener(type: 'fetch', listener: (event: FetchEvent) => void): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
}

const worker = self as unknown as WorkerScope;
const shell = __SCREEN_SHELL__;
const deps: Deps = { caches: self.caches, fetch: (input, init) => fetch(input, init) };

worker.addEventListener('install', (event) => {
  // No waiting: the older files stay stored, so the open page goes on working without a reload.
  event.waitUntil(install(shell, deps).then(() => worker.skipWaiting()));
});

worker.addEventListener('activate', (event) => {
  event.waitUntil(removeOldShells(shell.version, deps.caches).then(() => worker.clients.claim()));
});

worker.addEventListener('message', (event) => {
  if (event.data === 'claim') void worker.clients.claim();
});

worker.addEventListener('fetch', (event) => {
  const { request } = event;
  switch (strategyFor(request, worker.location.origin, shell.files)) {
    case 'page':
      event.respondWith(page(request, shell.version, deps));
      break;
    case 'immutable':
    case 'image':
      event.respondWith(cacheFirst(request, deps));
      break;
    case 'file': {
      const result = staleWhileRevalidate(request, shell.version, deps);
      event.respondWith(result.then(({ response }) => response));
      event.waitUntil(result.then(({ refreshed }) => refreshed));
      break;
    }
  }
});
