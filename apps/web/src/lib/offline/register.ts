/*
 * The service worker of the big screen, which lets `/screen` reload without a network. Its scope
 * stops at `/screen`; `scripts/postbuild.mjs` writes the file.
 */
const SCRIPT = '/screen-sw.js';
const SCOPE = '/screen';
/** Longer than any install on a slow venue network. */
const LIMIT_MS = 60_000;

/** True once the worker controls this page, with the page and its files stored. */
export async function keepScreen(): Promise<boolean> {
  // The development server builds no worker.
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return false;
  const container = navigator.serviceWorker;
  try {
    const registration = await container.register(SCRIPT, {
      scope: SCOPE,
      updateViaCache: 'none',
    });
    if (container.controller) return true;
    return await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), LIMIT_MS);
      const done = (value: boolean) => {
        clearTimeout(timer);
        resolve(value);
      };
      container.addEventListener('controllerchange', () => done(true), { once: true });
      const installing = registration.installing;
      installing?.addEventListener('statechange', () => {
        if (installing.state === 'redundant' && !registration.active) done(false);
      });
      // Already active and not in control, as after a forced reload: ask it to take over.
      registration.active?.postMessage('claim');
    });
  } catch {
    return false;
  }
}
