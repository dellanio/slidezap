import { isDemoProject } from '../env.js';
import { errorResponse, HttpError } from './respond.js';
import type { Handler } from './router.js';

/**
 * Serves Firebase Auth's sign-in helpers from our own origin, so browsers that block
 * third-party storage still work. Demo projects have no such host.
 */
export const proxyAuth: Handler = async ({ request, url, env }) => {
  if (isDemoProject(env)) return errorResponse('not_found');

  const target = new URL(
    url.pathname + url.search,
    `https://${env.FIREBASE_PROJECT_ID}.firebaseapp.com`,
  );
  const upstream = new Request(target, request);
  upstream.headers.delete('host');
  try {
    return await fetch(upstream, { redirect: 'manual' });
  } catch {
    throw new HttpError('unavailable', 'sign-in helper is unreachable');
  }
};
