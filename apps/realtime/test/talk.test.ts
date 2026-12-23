import { REACTION_KINDS } from '@slidezap/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { call } from './helpers.js';
import {
  connect,
  connectDevice,
  fakeHash,
  freshIp,
  join,
  nextBatch,
  openTestRoom,
  pairCookie,
  pid,
  postJson,
  value,
} from './room-helpers.js';

afterEach(() => vi.restoreAllMocks());

/** Everything the audience may ever be given: a list of what is allowed, not of what is not. */
const STATE_KEYS = [
  'status',
  'code',
  'deckId',
  'title',
  'author',
  'theme',
  'reactions',
  'slide',
  'maxSlideReached',
  'shareOn',
  'blackout',
  'slides',
  'links',
  'poll',
  'linksUntil',
];
const SLIDE_KEYS = ['n', 'title', 'w', 'h', 'h1280', 'h1920'];
const LINK_KEYS = ['id', 'slide', 'label', 'url'];
const POLL_KEYS = ['id', 'slide', 'open', 'up', 'down'];
const MESSAGE_KEYS: Record<string, string[]> = {
  snapshot: ['type', 'seq', 'now', 'state'],
  delta: ['type', 'seq', 'patch', 'burst'],
  burst: ['type', 'counts'],
  ended: ['type', 'linksUntil'],
  myVote: ['type', 'pollId', 'choice'],
  pong: ['type'],
};

function expectOnly(value: object, allowed: readonly string[]): void {
  expect(Object.keys(value).filter((key) => !allowed.includes(key))).toEqual([]);
}

interface Seen {
  slides?: object[];
  slidesAppend?: object[];
  links?: object[];
  linksAppend?: object[];
  poll?: object | null;
}

function expectPublicState(state: Seen & object, extra: string[] = []): void {
  expectOnly(state, [...STATE_KEYS, ...extra]);
  for (const slide of [...(state.slides ?? []), ...(state.slidesAppend ?? [])]) {
    expectOnly(slide, SLIDE_KEYS);
  }
  for (const link of [...(state.links ?? []), ...(state.linksAppend ?? [])]) {
    expectOnly(link, LINK_KEYS);
  }
  if (state.poll) expectOnly(state.poll, POLL_KEYS);
}

function expectPublicMessage(message: Record<string, unknown>): void {
  const allowed = MESSAGE_KEYS[String(message['type'])];
  expect(allowed, `unexpected message ${String(message['type'])}`).toBeDefined();
  expectOnly(message, allowed ?? []);
  if (message['type'] === 'snapshot') expectPublicState(message['state'] as object);
  if (message['type'] === 'delta') {
    expectPublicState(message['patch'] as object, ['slidesAppend', 'linksAppend']);
  }
  for (const counts of [message['counts'], message['burst']]) {
    if (counts) expectOnly(counts as object, REACTION_KINDS);
  }
}

describe('a whole talk', () => {
  it('[T1] never hands the audience notes, head counts, future slides or the full deck', async () => {
    const log = vi.spyOn(console, 'log');
    const room = await openTestRoom();
    /** Frames and response bodies, in the order the audience got them. */
    const early: string[] = [];
    const bodies: string[] = [];

    const read = async (path: string, init?: RequestInit) => {
      const response = await call(path, init);
      const text = await response.text();
      bodies.push(text);
      return { response, text };
    };
    const post = async (action: string, body: unknown) => {
      const response = await postJson(`/api/j/${room.code}/${action}`, body);
      bodies.push(await response.text());
      expect(response.status).toBe(204);
    };

    const first = await join(room.code, 1);
    const screenCookie = await pairCookie(room, 'screen');
    const screen = await connect(room.code, 'screen', { cookie: screenCookie });
    const remote = await connectDevice(room, 'remote');
    await read(`/api/j/${room.code}/state?pid=${pid(2)}`);

    remote.send({ type: 'nav', dir: 'next' });
    remote.send({ type: 'nav', dir: 'next' });
    remote.send({ type: 'share', on: false });
    remote.send({ type: 'goto', slide: 4 });
    await remote.settle();
    await first.settle();
    await read(`/api/j/${room.code}/state?pid=${pid(2)}`);
    const late = await join(room.code, 3);
    // Slide 4 is withheld: nobody may have its image yet.
    early.push(JSON.stringify([first.messages, late.messages]), ...bodies);
    expect(early.join()).not.toContain(fakeHash(4, 1280));
    expect(early.join()).not.toContain(fakeHash(4, 1920));

    remote.send({ type: 'share', on: true });
    remote.send({ type: 'blackout', on: true });
    remote.send({ type: 'qrExpand', on: true });
    remote.send({ type: 'timerReset' });
    remote.send({ type: 'blackout', on: false });
    remote.send({ type: 'pointer', x: 0.5, y: 0.5, mode: 'laser' });
    remote.send({ type: 'poll', open: true });
    await remote.settle();
    first.send({ type: 'vote', choice: 'up' });
    first.send({ type: 'react', kind: 'clap', count: 3 });
    first.send({ type: 'clickLink', linkId: 'l1' });
    screen.send({ type: 'ready', cachedSlides: 6 });
    await post('vote', { pid: pid(2), choice: 'down' });
    await post('react', { pid: pid(2), kind: 'heart', count: 2 });
    await post('click', { pid: pid(2), linkId: 'l2' });
    await nextBatch();
    remote.send({ type: 'poll', open: false });
    remote.send({ type: 'poll', open: true });
    await remote.settle();
    late.send({ type: 'vote', choice: 'down' });
    late.send({ type: 'sync' });
    await late.settle();
    await nextBatch();
    await read(`/api/j/${room.code}/state?pid=${pid(2)}`);

    remote.send({ type: 'end' });
    await first.closed();
    await late.closed();
    const after = await read(`/api/j/${room.code}/state`);
    expect(after.response.status).toBe(200);
    expect(after.text).toContain('"status":"ended"');

    const frames = [...first.messages, ...late.messages];
    expect(first.of('delta').length).toBeGreaterThan(4);
    expect(first.of('ended')).toHaveLength(1);
    for (const frame of frames) expectPublicMessage(frame);
    for (const body of bodies.filter(Boolean)) {
      const parsed = JSON.parse(body) as { seq: number; now: number; state: object };
      expectOnly(parsed, ['seq', 'now', 'state']);
      expectPublicState(parsed.state);
    }

    const everything = [JSON.stringify(frames), ...bodies].join('\n');
    for (const secret of [
      'SECRET-NOTE',
      'notesBySlide',
      'deckImages',
      'totalSlides',
      'connected',
      'reactions10s',
      'screenOnline',
      'screenPaired',
      'Title of slide 5',
      'Title of slide 6',
      fakeHash(5, 1280),
      fakeHash(5, 1920),
      fakeHash(6, 1280),
      fakeHash(6, 1920),
    ]) {
      expect(everything).not.toContain(secret);
    }

    // The screen and the remote did get what is theirs.
    expect(JSON.stringify(screen.messages)).toContain('deckImages');
    expect(JSON.stringify(remote.messages)).toContain('SECRET-NOTE');

    const lines = JSON.stringify(log.mock.calls);
    expect(lines).toContain('/api/j/:code/state');
    for (const secret of [
      pid(1),
      pid(2),
      pid(3),
      screenCookie.split('=')[1] as string,
      'https://example.com',
      'SECRET-NOTE',
      room.code,
    ]) {
      expect(lines).not.toContain(secret);
    }
  });
});

describe('a talk in numbers', () => {
  it('builds the summary from what happened', async () => {
    const room = await openTestRoom();
    const remote = await connectDevice(room, 'remote');
    const one = await join(room.code, 1);
    const two = await join(room.code, 2);
    await postJson(`/api/j/${room.code}/vote`, { pid: pid(3), choice: 'up' }, freshIp());

    remote.send({ type: 'poll', open: true });
    await remote.settle();
    one.send({ type: 'vote', choice: 'up' });
    two.send({ type: 'vote', choice: 'down' });
    one.send({ type: 'react', kind: 'clap', count: 2 });
    two.send({ type: 'react', kind: 'heart' });
    two.send({ type: 'react', kind: 'doubt' });
    one.send({ type: 'clickLink', linkId: 'l1' });
    one.send({ type: 'clickLink', linkId: 'l1' });
    two.send({ type: 'clickLink', linkId: 'l6' });
    await one.settle();
    await two.settle();

    const summary = value(await room.stub.end(room.roomId));
    expect(summary).toEqual({
      uniqueDevices: 3,
      peak: 3,
      openedLinkPct: 33,
      reactionsTotal: 3,
      reactionsByKind: { clap: 2, heart: 1 },
      polls: [{ slide: 1, up: 1, down: 1 }],
      topLinks: [{ label: 'Link 1', clicks: 1 }],
      durationMin: 0,
    });
    expect(value(await room.stub.end(room.roomId))).toEqual(summary);
  });
});
