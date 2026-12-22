/** The numbers of a finished talk, arranged for the screen and for the exported file. */
import type {
  QuizPlace,
  ReportPoint,
  ReportResponse,
  RoomReport,
  RoomSummary,
} from '@slidezap/protocol';

export interface Bar {
  label: string;
  value: number;
  /** Width against the largest, from 0 to 1. */
  share: number;
}

/** Largest first; equal values keep their order. */
export function barsOf(entries: readonly { label: string; value: number }[]): Bar[] {
  const sorted = [...entries].sort((a, b) => b.value - a.value);
  const most = sorted[0]?.value ?? 0;
  return sorted.map(({ label, value }) => ({ label, value, share: most ? value / most : 0 }));
}

export const linkBars = (topLinks: RoomSummary['topLinks']): Bar[] =>
  barsOf(
    topLinks
      .filter((link) => link.clicks > 0)
      .map(({ label, clicks }) => ({ label, value: clicks })),
  );

/** The last poll of the talk that got any vote, and how many had votes. */
export function lastPoll(polls: RoomSummary['polls']) {
  const voted = polls.filter((poll) => poll.up + poll.down > 0);
  const last = voted[voted.length - 1];
  return last ? { up: last.up, down: last.down, count: voted.length } : null;
}

/** The places of the podium that more than one person holds. */
export function tied(podium: readonly QuizPlace[]): Set<number> {
  const seen = new Set<number>();
  const shared = new Set<number>();
  for (const { place } of podium) (seen.has(place) ? shared : seen).add(place);
  return shared;
}

/** More columns than this cannot be told apart on a phone. */
export const TIMELINE_COLUMNS = 120;

/** Joins neighbouring points so that at most `max` are left: reactions add up, people do not. */
export function coarsen(
  { stepSeconds, timeline }: Pick<RoomReport, 'stepSeconds' | 'timeline'>,
  max = TIMELINE_COLUMNS,
): { stepSeconds: number; points: ReportPoint[] } {
  const group = Math.max(1, Math.ceil(timeline.length / max));
  const points: ReportPoint[] = [];
  for (let start = 0; start < timeline.length; start += group) {
    const part = timeline.slice(start, start + group);
    points.push({
      t: part[0]?.t ?? 0,
      reactions: part.reduce((total, point) => total + point.reactions, 0),
      connected: Math.max(...part.map((point) => point.connected)),
    });
  }
  return { stepSeconds: stepSeconds * group, points };
}

const two = (value: number) => String(value).padStart(2, '0');

/** A moment of the talk, as a clock: `0:40`, `12:05`, `1:02:00`. */
export function moment(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = two(seconds % 60);
  return hours ? `${hours}:${two(minutes)}:${rest}` : `${minutes}:${rest}`;
}

/** A length of time, with units both languages share: `45 s`, `1 min 20 s`, `1 h 05 min`. */
export function duration(seconds: number): string {
  if (seconds < 60) return `${seconds}\u00a0s`;
  if (seconds < 3600) {
    const rest = seconds % 60;
    const minutes = `${Math.floor(seconds / 60)}\u00a0min`;
    return rest ? `${minutes} ${rest}\u00a0s` : minutes;
  }
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${Math.floor(seconds / 3600)}\u00a0h ${two(minutes)}\u00a0min`;
}

export const EXPORT_FORMAT = 'slidezap.report';
export const EXPORT_VERSION = 1;

const iso = (at: number | null) => (at === null ? null : new Date(at).toISOString());

/**
 * The exported file. Spelled out field by field, so that nothing reaches it on its own: it holds
 * counts of the talk and no id of the room, the account or anyone in the audience. After a quiz it
 * also has the nicknames of the podium, which the people playing chose.
 */
export function exportOf(
  room: ReportResponse['room'],
  summary: RoomSummary,
  full: RoomReport,
  now: number,
) {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: new Date(now).toISOString(),
    talk: {
      title: room.deckTitle,
      startedAt: new Date(full.startedAt).toISOString(),
      endedAt: iso(room.endedAt),
      durationMinutes: summary.durationMin,
    },
    summary: {
      uniqueDevices: summary.uniqueDevices,
      peak: summary.peak,
      openedLinkPct: summary.openedLinkPct,
      reactionsTotal: summary.reactionsTotal,
      reactionsByKind: { ...summary.reactionsByKind },
      polls: summary.polls.map(({ slide, up, down }) => ({ slide, up, down })),
    },
    slides: full.slides.map(({ n, enteredAt, seconds, reactions, clicks }) => ({
      slide: n,
      enteredAt: iso(enteredAt),
      seconds,
      reactions,
      clicks,
    })),
    links: full.links.map(({ slide, label, clicks }) => ({ slide, label, clicks })),
    timeline: {
      stepSeconds: full.stepSeconds,
      points: full.timeline.map(({ t, reactions, connected }) => ({ t, reactions, connected })),
    },
    ...(full.quiz && {
      quiz: {
        players: full.quiz.players,
        podium: full.quiz.podium.map(({ place, nick, score }) => ({ place, nick, score })),
        rounds: full.quiz.rounds.map(({ question, options, correct, counts, medianSeconds }) => ({
          question,
          options: [...options],
          correct,
          counts: [...counts],
          medianSeconds,
        })),
      },
    }),
  };
}

/** A name any system accepts: the title without accents or symbols, and the day of the talk. */
export function exportName(title: string, startedAt: number): string {
  const slug = title
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  const date = new Date(startedAt);
  const day = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  return ['slidezap', slug, day].filter(Boolean).join('-') + '.json';
}
