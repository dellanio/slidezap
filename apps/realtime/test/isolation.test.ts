/* One account against another, on every route that asks for an account. */
import { PLAIN_COLORS } from '@slidezap/protocol';
import { beforeAll, describe, expect, it } from 'vitest';
import { invitePath } from '../src/db/invites.js';
import { routes } from '../src/routes.js';
import {
  api,
  deckOf,
  dumpDatabase,
  newUser,
  openApiRoom,
  readyDeck,
  roomOf,
  roomTables,
  sendImage,
  slideList,
  webp,
  type TestUser,
} from './account-helpers.js';
import { errorCode } from './helpers.js';

interface Victim {
  user: TestUser;
  deckId: string;
  rev: number;
  roomId: string;
  code: string;
}

interface Attack {
  run(intruder: TestUser, victim: Victim): Promise<Response>;
  /** 404 for anything named after the victim; lists and creations answer for the caller. */
  status: number;
}

const attack = (
  method: string,
  path: (victim: Victim) => string,
  body?: (victim: Victim) => unknown,
  status = 404,
): Attack => ({
  run: (intruder, victim) => api(intruder, method, path(victim), body?.(victim)),
  status,
});

const deck = (suffix: string) => (victim: Victim) => `/api/decks/${victim.deckId}${suffix}`;
const room = (suffix: string) => (victim: Victim) => `/api/rooms/${victim.roomId}${suffix}`;
const at = (path: string) => () => path;
const screen = () => ({ kind: 'screen' });

const ATTACKS: Record<string, Attack> = {
  'GET /api/me': attack('GET', at('/api/me'), undefined, 200),
  'POST /api/me': attack('POST', at('/api/me'), () => ({ token: 'any' }), 200),
  // Deletes the caller and nobody else.
  'DELETE /api/me': attack('DELETE', at('/api/me'), () => ({ confirm: 'EXCLUIR' }), 200),
  'GET /api/decks': attack('GET', at('/api/decks'), undefined, 200),
  'POST /api/decks': attack(
    'POST',
    at('/api/decks'),
    () => ({ title: 'mine', slideCount: 1 }),
    201,
  ),
  'GET /api/decks/:id': attack('GET', deck('')),
  'PATCH /api/decks/:id': attack('PATCH', deck(''), (v) => ({ rev: v.rev, title: 'stolen' })),
  'DELETE /api/decks/:id': attack('DELETE', deck('')),
  'GET /api/decks/:id/images': attack('GET', deck('/images')),
  'PUT /api/decks/:id/slides/:n/:size': {
    run: (intruder, victim) => sendImage(intruder, victim.deckId, 1, 1280, webp('stolen')),
    status: 404,
  },
  'POST /api/decks/:id/finish': attack('POST', deck('/finish'), () => ({ slides: slideList(2) })),
  'GET /api/decks/:id/quiz': attack('GET', deck('/quiz')),
  'PUT /api/decks/:id/quiz': attack('PUT', deck('/quiz'), (v) => ({
    rev: v.rev,
    enabled: true,
    podium: 3,
    rounds: [],
  })),
  'GET /api/decks/:id/phone': attack('GET', deck('/phone')),
  'PUT /api/decks/:id/phone': attack('PUT', deck('/phone'), (v) => ({
    rev: v.rev,
    layout: 'poster',
    palette: 'slides',
    own: PLAIN_COLORS,
    slides: [],
    pictures: [],
  })),
  'POST /api/rooms': attack('POST', at('/api/rooms'), (v) => ({ deckId: v.deckId })),
  'GET /api/rooms': attack('GET', at('/api/rooms'), undefined, 200),
  'GET /api/rooms/:id': attack('GET', room('')),
  'DELETE /api/rooms/:id': attack('DELETE', room('')),
  'POST /api/rooms/:id/pair': attack('POST', room('/pair'), screen),
  'POST /api/rooms/:id/revoke': attack('POST', room('/revoke'), screen),
  'POST /api/rooms/:id/end': attack('POST', room('/end')),
  'GET /api/rooms/:id/report': attack('GET', room('/report')),
  'POST /api/rooms/:id/reset-metrics': attack('POST', room('/reset-metrics')),
};

const PUBLIC = [
  'GET /api/config',
  'GET /api/j/:code/state',
  'POST /api/j/:code/vote',
  'POST /api/j/:code/react',
  'POST /api/j/:code/click',
  'POST /api/j/:code/flag',
  'POST /api/pair',
  // Asks for the operator's own credential, checked in admin.test.ts.
  'POST /api/admin/takedown',
  'GET /ws/:code/:role',
  'GET /img/:deckId/:hash',
  'GET /j/*',
  'HEAD /j/*',
  'GET /__/auth/*',
  'HEAD /__/auth/*',
  'POST /__/auth/*',
];

const name = (route: (typeof routes)[number]) => `${route.method} ${route.pattern}`;
const accountRoutes = routes.filter((route) => route.account).map(name);

let victim: Victim;

beforeAll(async () => {
  const user = await newUser();
  const ready = await readyDeck(user);
  const opened = await openApiRoom(user, ready.id);
  await api(user, 'POST', `/api/rooms/${opened.id}/pair`, { kind: 'screen' });
  const flag = await api(null, 'POST', `/api/j/${opened.code}/flag`, { reason: 'other' });
  expect(flag.status).toBe(204);
  victim = { user, deckId: ready.id, rev: ready.rev + 1, roomId: opened.id, code: opened.code };
});

describe('account against account', () => {
  it('[T2] has a case for every account route, and no route is public by oversight', () => {
    expect(Object.keys(ATTACKS).sort()).toEqual([...accountRoutes].sort());
    expect(routes.filter((route) => !route.account).map(name)).toEqual(PUBLIC);
  });

  it.each(accountRoutes)('[T2] %s gives the other account nothing', async (route) => {
    const attackCase = ATTACKS[route] as Attack;
    const intruder = await newUser();
    const database = await dumpDatabase();
    const tables = await roomTables(victim.code);
    const images = await deckOf(victim.deckId).list();

    const response = await attackCase.run(intruder, victim);

    expect(response.status).toBe(attackCase.status);
    if (attackCase.status === 404) expect(await errorCode(response)).toBe('not_found');
    else {
      const text = await response.text();
      expect(text).not.toContain(victim.deckId);
      expect(text).not.toContain(victim.roomId);
    }

    const after = await dumpDatabase();
    // Everything that was there is untouched, and only the caller's own deck may be new.
    // Deleting their account takes their own documents and nothing else.
    const own = [`users/${intruder.uid}`];
    if (route === 'DELETE /api/me') own.push(await invitePath(intruder.email));
    for (const [path, document] of database) {
      if (own.includes(path) && ['POST /api/decks', 'DELETE /api/me'].includes(route)) continue;
      expect(after.get(path)).toEqual(document);
    }
    const added = [...after.keys()].filter((path) => !database.has(path));
    expect(added).toHaveLength(route === 'POST /api/decks' ? 1 : 0);
    expect(await roomTables(victim.code)).toBe(tables);
    expect(await deckOf(victim.deckId).list()).toEqual(images);
    expect(await roomOf(victim.code).outcome(victim.roomId)).toEqual({ ok: true, value: null });
  });
});
