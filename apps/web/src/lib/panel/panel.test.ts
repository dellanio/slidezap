import type { Deck, DeckLink, RoomListItem, RoomSummary } from '@slidezap/protocol';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client.ts';
import { deckStatus, lastTalk } from './decks.ts';
import { draftOf, draftProblems, patchOf, rebase, type DeckDraft } from './draft.ts';
import { megabytes, shortDate, spacedPin, withoutScheme } from './format.ts';
import { bySlide, linkAddress, linkFrom } from './links.ts';
import { splitNotes } from './notesPaste.ts';
import { openRoom } from './openRoom.ts';
import { startPolling, type Page } from './poll.ts';
import { ReadProgress } from './progress.ts';
import { lastPoll, linkBars } from './report.ts';
import { deckOfFile, forgetDeck, matchFile, rememberUpload, type Store } from './resume.ts';
import { issuedFrom, minutesLeft, pairMemory, roomHeadline } from './room.ts';
import { titleFromFileName } from './title.ts';

const link = (id: string, over: Partial<DeckLink> = {}): DeckLink => ({
  id,
  slide: 1,
  label: id,
  url: `https://example.com/${id}`,
  active: true,
  ...over,
});

const draft = (over: Partial<DeckDraft> = {}): DeckDraft => ({
  title: 'Palestra',
  minutes: '',
  theme: 'ultravioleta',
  reactions: ['clap', 'heart'],
  download: true,
  links: [link('a'), link('b')],
  notes: { '1': 'um' },
  ...over,
});

describe('editor draft', () => {
  const deck = {
    title: 'Palestra',
    plannedMinutes: 30,
    settings: { theme: 'escura', reactions: ['heart', 'clap'], download: false },
  } as Deck;

  it('starts from the deck, with reactions in a fixed order', () => {
    expect(draftOf(deck, [], {})).toMatchObject({
      minutes: '30',
      reactions: ['clap', 'heart'],
      download: false,
    });
  });

  it('sends only what changed', () => {
    expect(patchOf(draft(), draft())).toBeNull();
    expect(patchOf(draft(), draft({ notes: { '1': 'um', '2': '' } }))).toBeNull();
    expect(patchOf(draft(), draft({ title: ' Nova ', minutes: '45' }))).toEqual({
      title: 'Nova',
      plannedMinutes: 45,
    });
    expect(patchOf(draft({ minutes: '10' }), draft())).toEqual({ plannedMinutes: null });
    expect(patchOf(draft(), draft({ theme: 'escura', notes: { '2': 'dois' } }))).toEqual({
      settings: { theme: 'escura', reactions: ['clap', 'heart'], download: true },
      notes: { '2': 'dois' },
    });
    expect(patchOf(draft(), draft({ download: false }))).toEqual({
      settings: { theme: 'ultravioleta', reactions: ['clap', 'heart'], download: false },
    });
    const off = draft({ links: [link('a', { active: false }), link('b')] });
    expect(patchOf(draft(), off)).toEqual({ links: off.links });
  });

  it('points at what cannot be saved', () => {
    expect(draftProblems(draft())).toEqual([]);
    expect(draftProblems(draft({ title: '  ', minutes: '0', reactions: [] }))).toEqual([
      'title',
      'minutes',
      'reactions',
    ]);
    expect(draftProblems(draft({ minutes: '481' }))).toEqual(['minutes']);
    expect(draftProblems(draft({ minutes: '12,5' }))).toEqual(['minutes']);
  });

  it('keeps what was typed on top of a newer version', () => {
    const base = draft();
    const mine = draft({
      title: 'Meu título',
      links: [link('a', { label: 'mudei' }), link('n')],
      notes: { '1': 'um', '3': 'três' },
    });
    const theirs = draft({
      title: 'Outro',
      minutes: '20',
      links: [link('a'), link('b', { active: false }), link('c')],
      notes: { '1': 'um revisto', '2': 'dois' },
    });
    expect(rebase(base, mine, theirs)).toEqual({
      title: 'Meu título',
      minutes: '20',
      theme: 'ultravioleta',
      reactions: ['clap', 'heart'],
      download: true,
      links: [link('a', { label: 'mudei' }), link('c'), link('n')],
      notes: { '1': 'um revisto', '2': 'dois', '3': 'três' },
    });
    expect(rebase(base, draft({ download: false }), theirs).download).toBe(false);
    expect(rebase(base, base, draft({ download: false })).download).toBe(false);
  });
});

describe('link form', () => {
  it('accepts web addresses, with or without the scheme', () => {
    expect(linkAddress(' exemplo.org.br/mapa ')).toBe('https://exemplo.org.br/mapa');
    expect(linkAddress('http://example.com')).toBe('http://example.com/');
    expect(linkAddress('example.com:8080/a')).toBe('https://example.com:8080/a');
  });

  it.each([
    '',
    'javascript:alert(1)',
    'mailto:a@example.com',
    'https://user:pass@example.com',
    'não é um endereço',
    'palavra',
  ])('refuses %j', (typed) => {
    expect(linkAddress(typed)).toBeNull();
  });

  it('labels with the domain when empty and keeps id and state when editing', () => {
    expect(linkFrom({ label: ' ', url: 'www.example.com/x', slide: 2 }, null)).toMatchObject({
      label: 'example.com',
      slide: 2,
      active: true,
    });
    const edited = linkFrom(
      { label: 'B', url: 'example.org', slide: 3 },
      link('a', { active: false }),
    );
    expect(edited).toMatchObject({ id: 'a', label: 'B', active: false });
    expect(linkFrom({ label: 'x', url: 'nada', slide: 1 }, null)).toBeNull();
    expect(linkFrom({ label: 'x', url: 'example.org', slide: 1 }, null)?.id).toMatch(
      /^[A-Za-z0-9_-]{1,32}$/,
    );
  });

  it('lists in slide order', () => {
    const links = [link('z', { slide: 3 }), link('a'), link('b')];
    expect(bySlide(links).map(({ id }) => id)).toEqual(['a', 'b', 'z']);
  });
});

describe('pasting notes', () => {
  it('splits on "Slide N" lines and on rules', () => {
    const text =
      'abertura\n\nSlide 3\nterceiro\nslide 3 mostra o mapa\n---\nquarto\nSLIDE 2:\nsegundo';
    expect(splitNotes(text, 10)).toEqual({
      notes: {
        '1': 'abertura',
        '2': 'segundo',
        '3': 'terceiro\nslide 3 mostra o mapa',
        '4': 'quarto',
      },
      outside: false,
      cut: false,
    });
  });

  it('says what was left out or cut', () => {
    expect(splitNotes('Slide 9\nfora', 3)).toEqual({ notes: {}, outside: true, cut: false });
    const long = splitNotes('a'.repeat(4001), 3);
    expect(long.cut).toBe(true);
    expect(long.notes['1']).toHaveLength(4000);
    expect(splitNotes('\n---\n', 3).notes).toEqual({});
  });
});

describe('upload helpers', () => {
  it('never lets the reading bar go back', () => {
    const progress = new ReadProgress();
    expect(progress.update(0, 4)).toEqual({ adjusting: false, share: 0 });
    expect(progress.update(3, 4)).toEqual({ adjusting: false, share: 0.75 });
    expect(progress.update(0, 4)).toEqual({ adjusting: true, share: 0.75 });
    expect(progress.update(4, 4)).toEqual({ adjusting: true, share: 1 });
  });

  it('remembers which file went to which deck', () => {
    const data = new Map<string, string>();
    const store: Store = {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => void data.set(key, value),
    };
    expect(matchFile(store, 'f1', 'd1')).toBe('unknown');
    rememberUpload(store, 'f1', 'd1');
    expect(deckOfFile(store, 'f1')).toBe('d1');
    expect(matchFile(store, 'f1', 'd1')).toBe('same');
    expect(matchFile(store, 'f2', 'd1')).toBe('different');
    rememberUpload(store, 'f2', 'd1');
    expect(deckOfFile(store, 'f1')).toBeNull();
    forgetDeck(store, 'd1');
    expect(deckOfFile(store, 'f2')).toBeNull();
    data.set('slidezap.uploads', 'not json');
    expect(deckOfFile(store, 'f1')).toBeNull();
  });

  it('makes a title from the file name', () => {
    expect(titleFromFileName('Cidades_que  esfriam.PDF', 'x')).toBe('Cidades que esfriam');
    expect(titleFromFileName('   .pdf', 'Apresentação')).toBe('Apresentação');
    expect(titleFromFileName(`${'a'.repeat(200)}.pdf`, 'x')).toHaveLength(120);
  });
});

describe('numbers and addresses', () => {
  it('writes them as the panel shows them', () => {
    expect(megabytes(10_275_000, 'pt-BR')).toBe('9,8 MB');
    expect(shortDate(Date.UTC(2026, 11, 9, 12), 'pt-BR')).toBe('9 dez');
    expect(shortDate(Date.UTC(2026, 11, 9, 12), 'en-GB')).toBe('9 Dec');
    expect(spacedPin('482917')).toBe('482 917');
    expect(withoutScheme('https://slidezap.example/j/K7QM')).toBe('slidezap.example/j/K7QM');
  });
});

describe('dashboard', () => {
  const deck = (imagesState: Deck['imagesState']) => ({ id: 'd', imagesState }) as Deck;
  const room = (over: Partial<RoomListItem>) =>
    ({
      deckId: 'd',
      status: 'ended',
      createdAt: 1,
      endedAt: 2,
      summary: null,
      ...over,
    }) as RoomListItem;

  it('says where each presentation stands', () => {
    expect(deckStatus(deck('uploading'), [])).toEqual({ kind: 'incomplete' });
    expect(deckStatus(deck('purged'), [])).toEqual({ kind: 'purged' });
    expect(deckStatus(deck('ready'), [room({ deckId: 'other' })])).toEqual({ kind: 'unused' });
    expect(deckStatus(deck('ready'), [room({ createdAt: 5 }), room({ createdAt: 9 })])).toEqual({
      kind: 'used',
      at: 9,
    });
  });

  it('picks the talk that ended last among those with a summary', () => {
    const summary = {} as RoomSummary;
    const rooms = [
      room({ id: 'live', status: 'live', endedAt: null }),
      room({ id: 'old', summary, endedAt: 10 }),
      room({ id: 'new', summary, endedAt: 20 }),
      room({ id: 'pending', endedAt: 30 }),
    ];
    expect(lastTalk(rooms)?.id).toBe('new');
    expect(lastTalk([])).toBeNull();
  });
});

describe('room ready', () => {
  it('names what is missing', () => {
    expect(roomHeadline('offline', 'online')).toBe('needScreen');
    expect(roomHeadline('waiting', 'offline')).toBe('needScreen');
    expect(roomHeadline('online', 'waiting')).toBe('needRemote');
    expect(roomHeadline('online', 'online')).toBe('allSet');
  });

  it('remembers a PIN while it is valid', () => {
    const data = new Map<string, string>();
    const memory = pairMemory(() => ({
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => void data.set(key, value),
      removeItem: (key) => void data.delete(key),
    }));
    memory.set('r1', 'screen', issuedFrom({ pin: '482917', expiresAt: 1000 }));
    expect(memory.get('r1', 'screen', 999)).toEqual({ secret: '482917', expiresAt: 1000 });
    expect(memory.get('r1', 'screen', 1000)).toBeNull();
    expect(memory.get('r1', 'remote', 0)).toBeNull();
    memory.forget('r1', 'screen');
    expect(memory.get('r1', 'screen', 0)).toBeNull();
    expect(
      pairMemory(() => {
        throw new Error('blocked');
      }).get('r1', 'screen', 0),
    ).toBeNull();
    expect(issuedFrom({ url: 'u', expiresAt: 1 }).secret).toBe('u');
    expect(minutesLeft(600_000, 1)).toBe(10);
    expect(minutesLeft(0, 1)).toBe(0);
  });

  it('asks only while the tab is visible, never twice at once', async () => {
    vi.useFakeTimers();
    let listener = () => {};
    const page: Page = {
      visibilityState: 'visible',
      addEventListener: (_type, found) => void (listener = found),
      removeEventListener: () => void (listener = () => {}),
    };
    let release = () => {};
    const task = vi.fn(() => new Promise<void>((resolve) => (release = resolve)));
    const stop = startPolling(task, 5000, page);
    listener();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(task).toHaveBeenCalledTimes(1);
    release();
    await vi.advanceTimersByTimeAsync(5000);
    expect(task).toHaveBeenCalledTimes(2);
    page.visibilityState = 'hidden';
    release();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(task).toHaveBeenCalledTimes(2);
    page.visibilityState = 'visible';
    listener();
    expect(task).toHaveBeenCalledTimes(3);
    stop();
    release();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(task).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});

describe('opening a room', () => {
  const api = (error: unknown, roomsOpen = true) => ({
    createRoom: async () => {
      if (error) throw error;
      return { id: 'r1', code: 'K7QM', audienceUrl: '' };
    },
    config: async () => ({
      signupMode: 'open' as const,
      signupCheck: null,
      roomsOpen,
      uploadsOpen: true,
    }),
  });

  it('says why it could not', async () => {
    expect(await openRoom(api(null), 'd')).toEqual({ kind: 'opened', id: 'r1' });
    for (const [code, kind] of [
      ['email_not_verified', 'email'],
      ['room_already_live', 'alreadyLive'],
      ['images_missing', 'notReady'],
      ['not_found', 'deckMissing'],
    ] as const) {
      expect(await openRoom(api(new ApiError(code, 409)), 'd')).toEqual({ kind });
    }
    const down = new ApiError('unavailable', 503);
    expect(await openRoom(api(down, false), 'd')).toEqual({ kind: 'closed' });
    expect(await openRoom(api(down), 'd')).toEqual({ kind: 'failed', error: down });
  });
});

describe('talk summary', () => {
  it('draws the bars against the most opened link', () => {
    expect(
      linkBars([
        { label: 'b', clicks: 29 },
        { label: 'a', clicks: 58 },
        { label: 'z', clicks: 0 },
      ]),
    ).toEqual([
      { label: 'a', value: 58, share: 1 },
      { label: 'b', value: 29, share: 0.5 },
    ]);
    expect(linkBars([])).toEqual([]);
  });

  it('shows the last poll somebody voted in', () => {
    const polls = [
      { slide: 1, up: 3, down: 1 },
      { slide: 4, up: 86, down: 31 },
      { slide: 9, up: 0, down: 0 },
    ];
    expect(lastPoll(polls)).toEqual({ up: 86, down: 31, count: 2 });
    expect(lastPoll([])).toBeNull();
  });
});
