import { errorResponse } from './respond.js';
import type { Handler } from './router.js';

const DECK_ID = /^[A-Za-z0-9_-]{1,64}$/;
const HASH = /^[0-9a-f]{32}$/;

/** `GET /img/:deckId/:hash`. The hash is the capability, and the bytes under it never change. */
export const getImage: Handler = async ({ url, env, ctx, params }) => {
  const deckId = params['deckId'] ?? '';
  const hash = params['hash'] ?? '';
  if (!DECK_ID.test(deckId) || !HASH.test(hash)) return errorResponse('not_found');

  // Without the query string, so it cannot be used to skip the cache. Off Cloudflare the cache is
  // the same disk that holds the images: a second copy, and one that outlives a deletion.
  const key = env.IMAGE_CACHE === 'off' ? null : new Request(url.origin + url.pathname);
  const cached = key && (await caches.default.match(key));
  if (cached) return cached;

  const data = await env.DECK.get(env.DECK.idFromName(deckId)).get(hash);
  if (!data) return errorResponse('not_found');

  const response = new Response(data, {
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
  if (key) ctx.waitUntil(caches.default.put(key, response.clone()));
  return response;
};
