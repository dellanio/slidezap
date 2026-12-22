import type { ReportResponse, RoomReport, RoomSummary } from '@slidezap/protocol';
import { describe, expect, it } from 'vitest';
import { barsOf, coarsen, duration, exportName, exportOf, moment, tied } from './report.ts';

const point = (t: number, reactions: number, connected: number) => ({ t, reactions, connected });

const full: RoomReport = {
  startedAt: Date.UTC(2026, 11, 21, 15, 0),
  stepSeconds: 10,
  slides: [
    { n: 1, enteredAt: Date.UTC(2026, 11, 21, 15, 0), seconds: 40, reactions: 2, clicks: 1 },
    { n: 2, enteredAt: null, seconds: 0, reactions: 0, clicks: 0 },
  ],
  timeline: [point(0, 1, 3), point(10, 1, 2)],
  links: [{ id: 'l1', slide: 1, label: 'Guide', clicks: 1 }],
};

const summary: RoomSummary = {
  uniqueDevices: 3,
  peak: 3,
  openedLinkPct: 33,
  reactionsTotal: 2,
  reactionsByKind: { clap: 2 },
  polls: [{ slide: 1, up: 2, down: 1 }],
  topLinks: [{ label: 'Guide', clicks: 1 }],
  durationMin: 1,
};

const room: ReportResponse['room'] = {
  id: 'ABCD-room-id',
  code: 'ABCD',
  deckId: 'deck-id',
  deckTitle: 'Cidades que respiram',
  status: 'ended',
  createdAt: full.startedAt,
  endedAt: full.startedAt + 40_000,
  linksUntil: full.startedAt + 1000,
  summary,
};

describe('the timeline on screen', () => {
  it('is kept as it is while it fits', () => {
    expect(coarsen(full)).toEqual({ stepSeconds: 10, points: full.timeline });
  });

  it('joins points past that: reactions add up and the most people stay', () => {
    const timeline = [point(0, 1, 5), point(10, 2, 9), point(20, 4, 3), point(30, 8, 4)];
    expect(coarsen({ stepSeconds: 10, timeline: [...timeline, point(40, 16, 1)] }, 3)).toEqual({
      stepSeconds: 20,
      points: [point(0, 3, 9), point(20, 12, 4), point(40, 16, 1)],
    });
  });
});

describe('writing times', () => {
  it('writes a moment as a clock', () => {
    expect([0, 40, 725, 3720].map(moment)).toEqual(['0:00', '0:40', '12:05', '1:02:00']);
  });

  it('writes a length with its units', () => {
    expect(
      [0, 45, 60, 80, 3900].map((seconds) => duration(seconds).replace(/\u00a0/g, ' ')),
    ).toEqual(['0 s', '45 s', '1 min', '1 min 20 s', '1 h 05 min']);
  });
});

it('keeps equal bars in order and draws none for nothing', () => {
  const none = [
    { label: 'a', value: 0 },
    { label: 'b', value: 0 },
  ];
  expect(barsOf(none)).toEqual([
    { label: 'a', value: 0, share: 0 },
    { label: 'b', value: 0, share: 0 },
  ]);
});

it('tells which places of the podium are shared', () => {
  const at = (place: number) => ({ place, nick: 'x', score: 1 });
  expect([...tied([at(1), at(1), at(3)])]).toEqual([1]);
  expect([...tied([at(1), at(2), at(2), at(2)])]).toEqual([2]);
  expect([...tied([])]).toEqual([]);
});

describe('the exported file', () => {
  it('names its format and version and carries the same numbers', () => {
    const file = exportOf(room, summary, full, Date.UTC(2026, 11, 22));
    expect(file).toMatchObject({
      format: 'slidezap.report',
      version: 1,
      exportedAt: '2026-12-22T00:00:00.000Z',
      talk: {
        title: 'Cidades que respiram',
        startedAt: '2026-12-21T15:00:00.000Z',
        endedAt: '2026-12-21T15:00:40.000Z',
        durationMinutes: 1,
      },
      summary: { uniqueDevices: 3, peak: 3, reactionsByKind: { clap: 2 } },
      slides: [
        { slide: 1, seconds: 40, reactions: 2, clicks: 1 },
        { slide: 2, enteredAt: null, seconds: 0 },
      ],
      links: [{ slide: 1, label: 'Guide', clicks: 1 }],
      timeline: { stepSeconds: 10, points: full.timeline },
    });
  });

  it('holds no id of the room, the account or a device', () => {
    const text = JSON.stringify(exportOf(room, summary, full, 0));
    for (const hidden of [room.id, room.code, room.deckId, '"pid"', '"uid"', '"id"']) {
      expect(text).not.toContain(hidden);
    }
  });

  it('carries the quiz when one was played, field by field, and nothing of it otherwise', () => {
    expect(exportOf(room, summary, full, 0)).not.toHaveProperty('quiz');

    const quiz: NonNullable<RoomReport['quiz']> = {
      players: 2,
      podium: [{ place: 1, nick: 'Ana', score: 150 }],
      rounds: [
        { question: 'Q?', options: ['a', 'b'], correct: 1, counts: [0, 2], medianSeconds: 4.2 },
      ],
    };
    const extra = { ...quiz, podium: [{ ...quiz.podium[0]!, pid: 'f'.repeat(32) }] };
    const file = exportOf(room, summary, { ...full, quiz: extra }, 0);
    expect(file.quiz).toEqual(quiz);
  });

  it('has a clean name with the day of the talk', () => {
    const day = new Date(2026, 11, 21, 12).getTime();
    expect(exportName('Ação & Reação: parte 2/3!', day)).toBe(
      'slidezap-acao-reacao-parte-2-3-2026-12-21.json',
    );
    expect(exportName('../..', day)).toBe('slidezap-2026-12-21.json');
    expect(exportName('a'.repeat(200), day)).toBe(`slidezap-${'a'.repeat(60)}-2026-12-21.json`);
  });
});
