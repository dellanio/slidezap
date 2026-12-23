/* The phone layout of a presentation: keeping it, taking it to a room and hiding it with the slide. */
import { env } from 'cloudflare:workers';
import {
  PALETTES,
  PLAIN_COLORS,
  type Deck,
  type DeckPhone,
  type DeckPhoneResponse,
  type PublicState,
} from '@slidezap/protocol';
import { describe, expect, it } from 'vitest';
import { roomStub } from '../src/room/open.js';
import { api, newUser, openApiRoom, read, readyDeck, type TestUser } from './account-helpers.js';
import { errorCode } from './helpers.js';
import {
  connect,
  connectDevice,
  join,
  pairCookie,
  type TestRoom,
  type TestSocket,
} from './room-helpers.js';

const phoneUrl = (deck: Deck) => `/api/decks/${deck.id}/phone`;
const PHONE: DeckPhone = {
  layout: 'magazine',
  palette: 'garden',
  own: PLAIN_COLORS,
  slides: [
    { n: 1, content: { kind: 'text', title: 'WORDS-1', paragraphs: ['First.'] } },
    {
      n: 2,
      content: {
        kind: 'table',
        title: 'WORDS-2',
        head: ['', 'Before', 'After'],
        rows: [{ name: 'Wait', cells: ['9 min', ''] }],
      },
    },
  ],
  pictures: [],
};

async function getPhone(user: TestUser, deck: Deck): Promise<DeckPhoneResponse> {
  const response = await api(user, 'GET', phoneUrl(deck));
  expect(response.status).toBe(200);
  return response.json<DeckPhoneResponse>();
}

async function savePhone(user: TestUser, deck: Deck, changes: Partial<DeckPhone> = {}) {
  const { rev } = await getPhone(user, deck);
  const response = await api(user, 'PUT', phoneUrl(deck), { rev, ...PHONE, ...changes });
  expect(response.status).toBe(200);
}

async function host(changes: Partial<DeckPhone> = {}) {
  const user = await newUser();
  const deck = await readyDeck(user);
  await savePhone(user, deck, changes);
  const opened = await openApiRoom(user, deck.id);
  const room: TestRoom = { roomId: opened.id, code: opened.code, stub: roomStub(env, opened.code) };
  return { user, room };
}

async function send(socket: TestSocket, message: object): Promise<void> {
  socket.send(message);
  await socket.settle();
}

const stateOf = async (room: TestRoom) => {
  const response = await api(null, 'GET', `/api/j/${room.code}/state`);
  return (await response.json<{ state: PublicState }>()).state;
};

describe('keeping a phone layout', () => {
  it('starts empty, and is replaced whole with the revision of the deck', async () => {
    const user = await newUser();
    const deck = await readyDeck(user);
    expect(await getPhone(user, deck)).toEqual({ phone: null, rev: deck.rev });

    const response = await api(user, 'PUT', phoneUrl(deck), { rev: deck.rev, ...PHONE });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ phone: PHONE, rev: deck.rev + 1 });
    expect(await getPhone(user, deck)).toEqual({ phone: PHONE, rev: deck.rev + 1 });

    const stale = await api(user, 'PUT', phoneUrl(deck), { rev: deck.rev, ...PHONE, slides: [] });
    expect(stale.status).toBe(409);
    expect(await errorCode(stale)).toBe('conflict');
    expect((await getPhone(user, deck)).phone?.slides).toHaveLength(2);
  });

  it('refuses what the schema refuses, and a slide past the end', async () => {
    const user = await newUser();
    const deck = await readyDeck(user);
    const [first] = PHONE.slides;
    for (const changes of [
      { layout: 'poster-2' },
      { palette: 'red' },
      { own: { ...PLAIN_COLORS, strong: 'url(https://example.com)' } },
      { slides: [first, first] },
      { slides: [{ ...first, n: 3 }] },
      { pictures: [3] },
    ]) {
      const response = await api(user, 'PUT', phoneUrl(deck), {
        rev: deck.rev,
        ...PHONE,
        ...changes,
      });
      expect(response.status, JSON.stringify(changes)).toBe(400);
    }
    expect(await read(`decks/${deck.id}/private/phone`)).toBeNull();
  });

  it('stays out of the deck, and is erased with it and with the account', async () => {
    const user = await newUser();
    const first = await readyDeck(user);
    const second = await readyDeck(user);
    await savePhone(user, first);
    await savePhone(user, second);
    for (const path of ['/api/decks', `/api/decks/${first.id}`]) {
      expect(await (await api(user, 'GET', path)).text()).not.toContain('WORDS-');
    }

    expect((await api(user, 'DELETE', `/api/decks/${first.id}`)).status).toBe(204);
    expect(await read(`decks/${first.id}/private/phone`)).toBeNull();
    expect(await read(`decks/${second.id}/private/phone`)).not.toBeNull();
    const erased = await api(user, 'DELETE', '/api/me', { confirm: 'EXCLUIR' });
    expect(await erased.json()).toEqual({ done: true });
    expect(await read(`decks/${second.id}/private/phone`)).toBeNull();
  });
});

describe('a phone layout taken to a room', () => {
  it('reaches the phones slide by slide, and never the big screen or the control', async () => {
    const { user, room } = await host();
    const remote = await connectDevice(room, 'remote');
    const cookie = await pairCookie(room, 'screen');
    const screen = await connect(room.code, 'screen', { cookie });
    await screen.next('snapshot');
    const phone = await join(room.code, 1);

    const before = await stateOf(room);
    expect(before.phone).toEqual({ layout: 'magazine', colors: PALETTES.garden });
    expect(before.slides[0]?.phone).toEqual(PHONE.slides[0]?.content);
    // The next slide is not announced to anyone.
    expect(JSON.stringify([before, phone.messages])).not.toContain('WORDS-2');

    await send(remote, { type: 'goto', slide: 2 });
    await phone.settle();
    expect(JSON.stringify(phone.messages)).toContain('WORDS-2');
    for (const socket of [remote, screen]) {
      await socket.settle();
      expect(JSON.stringify(socket.messages)).not.toMatch(/WORDS-|magazine/);
    }

    // Once the talk is over only the links are left.
    expect((await api(user, 'POST', `/api/rooms/${room.roomId}/end`)).status).toBe(200);
    expect(JSON.stringify(await stateOf(room))).not.toContain('WORDS-');
  });

  it('hides the words with the image', async () => {
    const { room } = await host();
    const remote = await connectDevice(room, 'remote');
    await send(remote, { type: 'blackout', on: true });
    expect(JSON.stringify(await stateOf(room))).not.toContain('WORDS-');
    await send(remote, { type: 'blackout', on: false });
    await send(remote, { type: 'share', on: false });
    await send(remote, { type: 'goto', slide: 2 });
    const paused = JSON.stringify(await stateOf(room));
    expect(paused).toContain('WORDS-1');
    expect(paused).not.toContain('WORDS-2');
  });

  it('is not there when the presenter kept the slides as they are', async () => {
    const { room } = await host({ layout: null });
    const state = await stateOf(room);
    expect(state.phone).toBeUndefined();
    expect(JSON.stringify(state)).not.toContain('WORDS-');
  });
});
