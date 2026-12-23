import { takeDown } from './http/admin.js';
import { getState, postClick, postReact, postVote } from './http/audience.js';
import { getAudiencePage } from './http/audiencePage.js';
import { proxyAuth } from './http/authProxy.js';
import { getConfig } from './http/config.js';
import { finishDeck, listImages, putImage } from './http/deckImages.js';
import { createDeck, deleteDeck, getDeck, listDecks, patchDeck } from './http/decks.js';
import { deleteMe } from './http/deleteAccount.js';
import { postFlag } from './http/flag.js';
import { getImage } from './http/images.js';
import { getMe, postMe } from './http/me.js';
import { pairDevice } from './http/pair.js';
import { getPhone, putPhone } from './http/phone.js';
import { getQuiz, putQuiz } from './http/quiz.js';
import type { Route } from './http/router.js';
import {
  createRoom,
  deleteRoom,
  endRoom,
  getReport,
  getRoom,
  listRooms,
  resetMetrics,
  revokeDevice,
  startPairing,
} from './http/rooms.js';
import { connectSocket } from './http/ws.js';

export const routes: readonly Route[] = [
  { method: 'GET', pattern: '/api/config', handler: getConfig },
  { method: 'GET', pattern: '/api/me', handler: getMe, account: true },
  { method: 'POST', pattern: '/api/me', handler: postMe, account: true },
  { method: 'DELETE', pattern: '/api/me', handler: deleteMe, account: true },
  { method: 'GET', pattern: '/api/decks', handler: listDecks, account: true },
  { method: 'POST', pattern: '/api/decks', handler: createDeck, account: true },
  { method: 'GET', pattern: '/api/decks/:id', handler: getDeck, account: true },
  { method: 'PATCH', pattern: '/api/decks/:id', handler: patchDeck, account: true },
  { method: 'DELETE', pattern: '/api/decks/:id', handler: deleteDeck, account: true },
  { method: 'GET', pattern: '/api/decks/:id/images', handler: listImages, account: true },
  { method: 'PUT', pattern: '/api/decks/:id/slides/:n/:size', handler: putImage, account: true },
  { method: 'POST', pattern: '/api/decks/:id/finish', handler: finishDeck, account: true },
  { method: 'GET', pattern: '/api/decks/:id/quiz', handler: getQuiz, account: true },
  { method: 'PUT', pattern: '/api/decks/:id/quiz', handler: putQuiz, account: true },
  { method: 'GET', pattern: '/api/decks/:id/phone', handler: getPhone, account: true },
  { method: 'PUT', pattern: '/api/decks/:id/phone', handler: putPhone, account: true },
  { method: 'POST', pattern: '/api/rooms', handler: createRoom, account: true },
  { method: 'GET', pattern: '/api/rooms', handler: listRooms, account: true },
  { method: 'GET', pattern: '/api/rooms/:id', handler: getRoom, account: true },
  { method: 'DELETE', pattern: '/api/rooms/:id', handler: deleteRoom, account: true },
  { method: 'POST', pattern: '/api/rooms/:id/pair', handler: startPairing, account: true },
  { method: 'POST', pattern: '/api/rooms/:id/revoke', handler: revokeDevice, account: true },
  { method: 'POST', pattern: '/api/rooms/:id/end', handler: endRoom, account: true },
  { method: 'GET', pattern: '/api/rooms/:id/report', handler: getReport, account: true },
  {
    method: 'POST',
    pattern: '/api/rooms/:id/reset-metrics',
    handler: resetMetrics,
    account: true,
  },
  { method: 'GET', pattern: '/api/j/:code/state', handler: getState },
  { method: 'POST', pattern: '/api/j/:code/vote', handler: postVote },
  { method: 'POST', pattern: '/api/j/:code/react', handler: postReact },
  { method: 'POST', pattern: '/api/j/:code/click', handler: postClick },
  { method: 'POST', pattern: '/api/j/:code/flag', handler: postFlag },
  { method: 'POST', pattern: '/api/pair', handler: pairDevice },
  { method: 'POST', pattern: '/api/admin/takedown', handler: takeDown },
  { method: 'GET', pattern: '/ws/:code/:role', handler: connectSocket },
  { method: 'GET', pattern: '/img/:deckId/:hash', handler: getImage },
  { method: 'GET', pattern: '/j/*', handler: getAudiencePage },
  { method: 'HEAD', pattern: '/j/*', handler: getAudiencePage },
  { method: 'GET', pattern: '/__/auth/*', handler: proxyAuth },
  { method: 'HEAD', pattern: '/__/auth/*', handler: proxyAuth },
  { method: 'POST', pattern: '/__/auth/*', handler: proxyAuth },
];
