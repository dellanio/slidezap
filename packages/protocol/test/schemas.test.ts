import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { LIMITS } from '../src/limits.js';
import {
  adminTakedownSchema,
  audienceMessageSchema,
  deckCreateSchema,
  deckFinishSchema,
  deckPatchSchema,
  deckQuizSchema,
  deleteAccountSchema,
  flagSchema,
  httpClickSchema,
  httpReactSchema,
  httpVoteSchema,
  messageSchemaFor,
  pairSchema,
  pairStartSchema,
  remoteMessageSchema,
  roomCreateSchema,
  screenMessageSchema,
} from '../src/schemas.js';
import type { AudienceMessage, RemoteMessage, Role, ScreenMessage } from '../src/types.js';

const ok = (schema: v.GenericSchema, input: unknown) => v.safeParse(schema, input).success;
const pid = '0123456789abcdef0123456789abcdef';

const audience: AudienceMessage[] = [
  { type: 'hello', participantId: pid },
  { type: 'react', kind: 'clap' },
  { type: 'react', kind: 'wow', count: 5 },
  { type: 'vote', choice: 'down' },
  { type: 'clickLink', linkId: 'l_1-A' },
  { type: 'quizJoin', nick: 'Ana' },
  { type: 'quizAnswer', round: 'r1', choice: 3 },
  { type: 'sync' },
  { type: 'ping' },
];
const screen: ScreenMessage[] = [
  { type: 'nav', dir: 'next' },
  { type: 'goto', slide: 120 },
  { type: 'blackout', on: true },
  { type: 'timerReset' },
  { type: 'ready', cachedSlides: 0 },
  { type: 'ready', cachedSlides: 40, offlineSlide: 3 },
  { type: 'sync' },
  { type: 'ping' },
];
const remote: RemoteMessage[] = [
  { type: 'nav', dir: 'prev' },
  { type: 'goto', slide: 1 },
  { type: 'blackout', on: false },
  { type: 'timerReset' },
  { type: 'qrExpand', on: true },
  { type: 'share', on: false },
  { type: 'poll', open: true },
  { type: 'pointer', x: 0, y: 1, mode: 'laser' },
  { type: 'pointer', x: 0.5, y: 0.5, mode: 'spotlight', tap: true },
  { type: 'pointer', off: true },
  { type: 'end' },
  { type: 'quizStart' },
  { type: 'quizPause', on: true },
  { type: 'quizReveal' },
  { type: 'quizNext' },
  { type: 'quizEnd' },
  { type: 'sync' },
  { type: 'ping' },
];
const byRole = { audience, screen, remote };

describe('messages', () => {
  it.each(Object.entries(byRole))('accepts every %s message unchanged', (role, messages) => {
    const schema = messageSchemaFor(role as Role);
    for (const message of messages) expect(v.parse(schema, message)).toEqual(message);
  });

  it.each(Object.entries(byRole))('refuses unknown keys from %s', (role, messages) => {
    const schema = messageSchemaFor(role as Role);
    for (const message of messages) {
      expect(ok(schema, { ...message, extra: 1 })).toBe(false);
      const proto = JSON.parse(`{"__proto__":1,${JSON.stringify(message).slice(1)}`) as unknown;
      expect(ok(schema, proto)).toBe(false);
    }
  });

  it('keeps each role to its own commands', () => {
    const refuses = (schema: v.GenericSchema, messages: { type: string }[], types: string[]) => {
      for (const type of types) {
        const samples = messages.filter((m) => m.type === type);
        expect(samples.length).toBeGreaterThan(0);
        for (const message of samples) expect(ok(schema, message)).toBe(false);
      }
    };
    refuses(audienceMessageSchema, remote, ['nav', 'goto', 'blackout', 'share', 'poll', 'end']);
    refuses(screenMessageSchema, remote, ['qrExpand', 'share', 'poll', 'pointer', 'end']);
    refuses(screenMessageSchema, audience, ['hello', 'react', 'vote', 'clickLink']);
    refuses(remoteMessageSchema, audience, ['hello', 'react', 'vote', 'clickLink']);
    refuses(remoteMessageSchema, screen, ['ready']);
    const host = ['quizStart', 'quizPause', 'quizReveal', 'quizNext', 'quizEnd'];
    refuses(audienceMessageSchema, remote, host);
    refuses(screenMessageSchema, remote, host);
    refuses(screenMessageSchema, audience, ['quizJoin', 'quizAnswer']);
    refuses(remoteMessageSchema, audience, ['quizJoin', 'quizAnswer']);
  });

  it.each([
    null,
    1,
    'ping',
    [],
    {},
    { type: 'quizJoin' },
    { type: 'hello', participantId: pid.toUpperCase() },
    { type: 'hello', participantId: pid.slice(1) },
    { type: 'hello', participantId: `${pid}0` },
    { type: 'react', kind: 'fire' },
    { type: 'react', kind: 'clap', count: 0 },
    { type: 'react', kind: 'clap', count: 6 },
    { type: 'react', kind: 'clap', count: 1.5 },
    { type: 'vote', choice: 'yes' },
    { type: 'clickLink', linkId: '' },
    { type: 'clickLink', linkId: 'a b' },
    { type: 'clickLink', linkId: 'a'.repeat(33) },
  ])('refuses the audience message %j', (message) => {
    expect(ok(audienceMessageSchema, message)).toBe(false);
  });

  it.each([
    { type: 'pointer', x: -0.01, y: 0, mode: 'laser' },
    { type: 'pointer', x: 0, y: 1.01, mode: 'laser' },
    { type: 'pointer', x: Number.NaN, y: 0, mode: 'laser' },
    { type: 'pointer', x: 0, y: Number.POSITIVE_INFINITY, mode: 'laser' },
    { type: 'pointer', x: '0', y: 0, mode: 'laser' },
    { type: 'pointer', x: 0, y: 0 },
    { type: 'pointer', off: false },
    { type: 'pointer', off: true, x: 0 },
    { type: 'goto', slide: 0 },
    { type: 'goto', slide: 121 },
    { type: 'goto', slide: 1.5 },
    { type: 'nav', dir: 'up' },
  ])('refuses the remote message %j', (message) => {
    expect(ok(remoteMessageSchema, message)).toBe(false);
  });
});

describe('deck bodies', () => {
  const link = { id: 'l1', slide: 1, label: 'Docs', url: 'https://Example.com', active: true };
  const patch = (body: object) => ok(deckPatchSchema, { rev: 1, ...body });

  it('validates a new deck', () => {
    expect(v.parse(deckCreateSchema, { title: '  Talk  ', slideCount: 1 })).toEqual({
      title: 'Talk',
      slideCount: 1,
    });
    expect(ok(deckCreateSchema, { title: 'T', slideCount: 120, plannedMinutes: null })).toBe(true);
    expect(ok(deckCreateSchema, { title: 'T', slideCount: 1, plannedMinutes: 480 })).toBe(true);
    for (const bad of [
      { title: '   ', slideCount: 1 },
      { title: 'a'.repeat(LIMITS.deckTitle + 1), slideCount: 1 },
      { title: 'T', slideCount: 0 },
      { title: 'T', slideCount: 121 },
      { title: 'T', slideCount: 1, plannedMinutes: 0 },
      { title: 'T', slideCount: 1, plannedMinutes: 481 },
      { title: 'T', slideCount: 1, ownerUid: 'x' },
    ]) {
      expect(ok(deckCreateSchema, bad)).toBe(false);
    }
  });

  it('takes the permission to download the slides, and only as yes or no', () => {
    const settings = { theme: 'escura', reactions: ['clap'] };
    for (const download of [true, false]) {
      expect(ok(deckCreateSchema, { title: 'T', slideCount: 1, download })).toBe(true);
      expect(patch({ settings: { ...settings, download } })).toBe(true);
    }
    expect(ok(deckCreateSchema, { title: 'T', slideCount: 1, download: 'yes' })).toBe(false);
    expect(patch({ settings: { ...settings, download: 1 } })).toBe(false);
  });

  it('requires rev and at least one change', () => {
    expect(patch({})).toBe(false);
    expect(ok(deckPatchSchema, { title: 'T' })).toBe(false);
    expect(patch({ title: 'T' })).toBe(true);
    expect(patch({ plannedMinutes: null })).toBe(true);
    expect(patch({ links: [] })).toBe(true);
    expect(patch({ notes: {} })).toBe(true);
    expect(patch({ title: 'T', slideCount: 2 })).toBe(false);
  });

  it('takes 1 to 6 distinct reactions', () => {
    const settings = (reactions: string[]) => patch({ settings: { theme: 'escura', reactions } });
    expect(settings(['clap'])).toBe(true);
    expect(settings(['clap', 'heart', 'idea', 'laugh', 'wow', 'doubt'])).toBe(true);
    expect(settings([])).toBe(false);
    expect(settings(['clap', 'clap'])).toBe(false);
    expect(settings(['fire'])).toBe(false);
    expect(patch({ settings: { theme: 'clara', reactions: ['clap'] } })).toBe(false);
  });

  it('normalizes links and refuses unsafe or repeated ones', () => {
    const parsed = v.parse(deckPatchSchema, { rev: 1, links: [link] });
    expect(parsed.links?.[0]?.url).toBe('https://example.com/');
    for (const bad of [
      [{ ...link, url: 'javascript:alert(1)' }],
      [{ ...link, url: 'data:text/html,x' }],
      [{ ...link, url: 'https://a:b@example.com' }],
      [{ ...link, id: 'bad id' }],
      [{ ...link, slide: 121 }],
      [{ ...link, label: ' ' }],
      [{ ...link, label: 'a'.repeat(LIMITS.linkLabel + 1) }],
      [{ ...link, clicks: 1 }],
      [link, link],
      Array.from({ length: LIMITS.linksPerDeck + 1 }, (_, i) => ({ ...link, id: `l${i}` })),
    ]) {
      expect(patch({ links: bad })).toBe(false);
    }
  });

  it('keys notes by slide number', () => {
    const notes = { '1': '', '99': 'b', '120': 'c'.repeat(LIMITS.notesPerSlide) };
    expect(v.parse(deckPatchSchema, { rev: 0, notes }).notes).toEqual(notes);
    for (const key of ['0', '121', '01', '1.5', 'a', '__proto__', 'constructor']) {
      expect(patch({ notes: JSON.parse(`{"${key}":"x"}`) as unknown })).toBe(false);
    }
    expect(patch({ notes: [] })).toBe(false);
    expect(patch({ notes: { '1': 5 } })).toBe(false);
    expect(patch({ notes: { '1': 'a'.repeat(LIMITS.notesPerSlide + 1) } })).toBe(false);
  });

  it('validates the finishing slide list', () => {
    const slide = { n: 1, title: 'Intro', w: 1920, h: 1080 };
    const finish = (slides: object[]) => ok(deckFinishSchema, { slides });
    expect(finish([slide])).toBe(true);
    expect(finish([])).toBe(false);
    expect(finish([slide, slide])).toBe(false);
    expect(finish([{ ...slide, title: 'a'.repeat(LIMITS.slideTitle + 1) }])).toBe(false);
    expect(finish([{ ...slide, w: 0 }])).toBe(false);
    expect(finish([{ ...slide, h1280: 'x' }])).toBe(false);
  });
});

describe('room and account bodies', () => {
  it('validates room creation and pairing', () => {
    expect(ok(roomCreateSchema, { deckId: 'AbC123' })).toBe(true);
    expect(ok(roomCreateSchema, { deckId: 'a/b' })).toBe(false);
    expect(ok(pairStartSchema, { kind: 'remote' })).toBe(true);
    expect(ok(pairStartSchema, { kind: 'audience' })).toBe(false);
    expect(v.parse(pairSchema, { code: ' abcd', kind: 'screen', secret: '012345' })).toEqual({
      code: 'ABCD',
      kind: 'screen',
      secret: '012345',
    });
    expect(ok(pairSchema, { code: 'AB0D', kind: 'screen', secret: '012345' })).toBe(false);
    expect(ok(pairSchema, { code: 'ABCD', kind: 'screen', secret: '12345' })).toBe(false);
    expect(ok(pairSchema, { code: 'ABCD', kind: 'remote', secret: 'a'.repeat(129) })).toBe(false);
  });

  it('validates the HTTP fallback bodies', () => {
    expect(ok(httpVoteSchema, { pid, choice: 'up' })).toBe(true);
    expect(ok(httpVoteSchema, { pid: 'x', choice: 'up' })).toBe(false);
    expect(ok(httpReactSchema, { pid, kind: 'clap', count: 5 })).toBe(true);
    expect(ok(httpReactSchema, { pid, kind: 'clap' })).toBe(false);
    expect(ok(httpReactSchema, { pid, kind: 'clap', count: 6 })).toBe(false);
    expect(ok(httpClickSchema, { pid, linkId: 'l1' })).toBe(true);
    expect(ok(httpClickSchema, { pid, linkId: 'l1', url: 'x' })).toBe(false);
  });

  it('validates reports and account deletion', () => {
    expect(ok(flagSchema, { reason: 'phishing' })).toBe(true);
    expect(ok(flagSchema, { reason: 'other', details: 'a'.repeat(500) })).toBe(true);
    expect(ok(flagSchema, { reason: 'other', details: 'a'.repeat(501) })).toBe(false);
    expect(ok(flagSchema, { reason: 'spam' })).toBe(false);
    expect(ok(deleteAccountSchema, { confirm: 'EXCLUIR' })).toBe(true);
    expect(ok(deleteAccountSchema, { confirm: 'excluir' })).toBe(false);
  });

  it('validates the takedown of a room', () => {
    expect(ok(adminTakedownSchema, { roomId: 'ABCDef123' })).toBe(true);
    expect(ok(adminTakedownSchema, { roomId: 'a/b' })).toBe(false);
    expect(ok(adminTakedownSchema, { roomId: 'abc', code: 'ABCD' })).toBe(false);
    expect(ok(adminTakedownSchema, {})).toBe(false);
  });
});

describe('the quiz of a presentation', () => {
  const round = {
    id: 'r1',
    question: 'Which one?',
    options: ['This', 'That'],
    correct: 1,
    seconds: 20,
    basePoints: 100,
  };
  const body = { rev: 1, enabled: true, podium: 3, rounds: [round] };
  const withRound = (changes: object) => ({ ...body, rounds: [{ ...round, ...changes }] });
  const rounds = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ ...round, id: `r${i}` }));

  it('accepts the limits', () => {
    const accepted = [
      body,
      { ...body, enabled: false, rounds: [] },
      { ...body, podium: 1 },
      { ...body, podium: 5, rounds: rounds(30) },
      withRound({ options: ['a', 'b', 'c', 'd'], correct: 3 }),
      withRound({ seconds: 5, basePoints: 1000 }),
      withRound({ seconds: 120 }),
      withRound({ question: 'q'.repeat(200), options: ['o'.repeat(80), 'x'] }),
    ];
    for (const input of accepted) expect(ok(deckQuizSchema, input)).toBe(true);
  });

  it('refuses everything else', () => {
    const refused = [
      { ...body, podium: 2 },
      { ...body, extra: 1 },
      { rev: 1, podium: 3, rounds: [] },
      { ...body, rounds: rounds(31) },
      { ...body, rounds: [round, round] },
      withRound({ id: 'a b' }),
      withRound({ question: '   ' }),
      withRound({ question: 'q'.repeat(201) }),
      withRound({ options: ['only'], correct: 0 }),
      withRound({ options: ['a', 'b', 'c', 'd', 'e'] }),
      withRound({ options: ['same', ' same '] }),
      withRound({ options: ['a', ' '] }),
      withRound({ options: ['a', 'o'.repeat(81)] }),
      withRound({ correct: 2 }),
      withRound({ correct: -1 }),
      withRound({ correct: 0.5 }),
      withRound({ seconds: 4 }),
      withRound({ seconds: 121 }),
      withRound({ basePoints: 99 }),
      withRound({ basePoints: 1001 }),
    ];
    for (const input of refused) expect(ok(deckQuizSchema, input)).toBe(false);
  });
});
