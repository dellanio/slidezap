/* Letting the audience take the slides away: the choice of the presenter, and what the phones get. */
import { env } from 'cloudflare:workers';
import type { Deck, DeckDetailResponse, DeckResponse, PublicState } from '@slidezap/protocol';
import { describe, expect, it } from 'vitest';
import { roomStub } from '../src/room/open.js';
import {
  api,
  finish,
  newDeck,
  newUser,
  openApiRoom,
  read,
  uploadAll,
  write,
  type TestUser,
} from './account-helpers.js';
import { connectDevice, join, type TestRoom } from './room-helpers.js';

async function create(user: TestUser, body: object = {}): Promise<Deck> {
  const input = { title: 'Demo talk', slideCount: 3, ...body };
  const response = await api(user, 'POST', '/api/decks', input);
  expect(response.status).toBe(201);
  return (await response.json<DeckResponse>()).deck;
}

async function change(user: TestUser, deck: Deck, settings: object): Promise<Deck> {
  const response = await api(user, 'PATCH', `/api/decks/${deck.id}`, { rev: deck.rev, settings });
  expect(response.status).toBe(200);
  return (await response.json<DeckResponse>()).deck;
}

const settingsOf = async (user: TestUser, deck: Deck) =>
  (await (await api(user, 'GET', `/api/decks/${deck.id}`)).json<DeckDetailResponse>()).deck
    .settings;

const stateOf = async (code: string) =>
  (await (await api(null, 'GET', `/api/j/${code}/state`)).json<{ state: PublicState }>()).state;

async function host(user: TestUser, deck: Deck): Promise<TestRoom> {
  await uploadAll(user, deck);
  await finish(user, deck);
  const { id, code } = await openApiRoom(user, deck.id);
  return { roomId: id, code, stub: roomStub(env, code) };
}

const end = async (user: TestUser, room: TestRoom) =>
  expect((await api(user, 'POST', `/api/rooms/${room.roomId}/end`)).status).toBe(200);

describe('the permission to download the slides', () => {
  it('is what the presenter chose when creating the presentation', async () => {
    const user = await newUser();
    const yes = await create(user, { download: true });
    const no = await create(user, { download: false });
    expect(yes.settings.download).toBe(true);
    expect((await settingsOf(user, yes)).download).toBe(true);
    expect((await settingsOf(user, no)).download).toBe(false);
    // Nobody was asked: a page from before the question existed is still open somewhere.
    expect((await newDeck(user)).settings.download).toBe(false);
  });

  it('changes later, and stays when only the other settings change', async () => {
    const user = await newUser();
    const look = { theme: 'escura', reactions: ['clap'] };
    const deck = await create(user, { download: true });
    const dark = await change(user, deck, look);
    expect(dark.settings).toEqual({ ...look, download: true });
    expect(await settingsOf(user, deck)).toEqual({ ...look, download: true });
    await change(user, dark, { ...look, download: false });
    expect((await settingsOf(user, deck)).download).toBe(false);
  });

  it('is off for a presentation stored before it existed', async () => {
    const user = await newUser();
    const deck = await create(user, { download: true });
    const path = `decks/${deck.id}`;
    const stored = await read(path);
    const { theme, reactions } = deck.settings;
    await write({ kind: 'set', path, data: { ...stored, settings: { theme, reactions } } });
    expect(await settingsOf(user, deck)).toEqual({ theme, reactions, download: false });
    const list = await (await api(user, 'GET', '/api/decks')).json<{ decks: Deck[] }>();
    expect(list.decks[0]?.settings.download).toBe(false);
  });
});

describe('taking the slides away after a talk', () => {
  it('reaches the phones with the end, whether they are connected or come later', async () => {
    const user = await newUser();
    const room = await host(user, await create(user, { download: true }));
    const remote = await connectDevice(room, 'remote');
    const phone = await join(room.code, 1);
    remote.send({ type: 'goto', slide: 2 });
    await remote.settle();
    expect((await stateOf(room.code)).download).toBeUndefined();

    await end(user, room);
    await phone.closed();
    await remote.closed();
    const over = await stateOf(room.code);
    expect(over.download).toBe(true);
    // Slide 3 was never shown: the file cannot have it.
    expect(over.slides.map(({ n }) => n)).toEqual([1, 2]);
    const last = phone.of('delta').at(-1) as { patch?: Partial<PublicState> } | undefined;
    expect(last?.patch).toMatchObject({ status: 'ended', download: true });
    expect(JSON.stringify(remote.messages)).not.toContain('download');
  });

  it('is not offered when the presenter said no', async () => {
    const user = await newUser();
    const room = await host(user, await create(user, { download: false }));
    const phone = await join(room.code, 1);
    await end(user, room);
    await phone.closed();
    const over = await stateOf(room.code);
    expect(over.status).toBe('ended');
    expect(JSON.stringify([over, phone.messages])).not.toContain('download');
  });
});
