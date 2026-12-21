import { getState, postClick, postReact, postVote } from './http/audience.js';
import { proxyAuth } from './http/authProxy.js';
import { getConfig } from './http/config.js';
import { createDevRoom, endDevRoom } from './http/dev.js';
import { getImage } from './http/images.js';
import { pairDevice } from './http/pair.js';
import type { Route } from './http/router.js';
import { connectSocket } from './http/ws.js';

export const routes: readonly Route[] = [
  { method: 'GET', pattern: '/api/config', handler: getConfig },
  { method: 'GET', pattern: '/api/j/:code/state', handler: getState },
  { method: 'POST', pattern: '/api/j/:code/vote', handler: postVote },
  { method: 'POST', pattern: '/api/j/:code/react', handler: postReact },
  { method: 'POST', pattern: '/api/j/:code/click', handler: postClick },
  { method: 'POST', pattern: '/api/pair', handler: pairDevice },
  { method: 'POST', pattern: '/api/dev/rooms', handler: createDevRoom },
  { method: 'POST', pattern: '/api/dev/rooms/:code/end', handler: endDevRoom },
  { method: 'GET', pattern: '/ws/:code/:role', handler: connectSocket },
  { method: 'GET', pattern: '/img/:deckId/:hash', handler: getImage },
  { method: 'GET', pattern: '/__/auth/*', handler: proxyAuth },
  { method: 'HEAD', pattern: '/__/auth/*', handler: proxyAuth },
  { method: 'POST', pattern: '/__/auth/*', handler: proxyAuth },
];
