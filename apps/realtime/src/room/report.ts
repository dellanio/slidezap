/*
 * The detailed report of a talk, built from the room's own tables when it ends. Counts only:
 * no participant id is read into it.
 */
import {
  LIMITS,
  type ReportLink,
  type ReportPoint,
  type ReportSlide,
  type RoomDeck,
  type RoomReport,
  type RoomState,
} from '@slidezap/protocol';
import type { RoomStore } from './store.js';

const WINDOW_SECONDS = LIMITS.reportWindowMs / 1000;

/** Windows are joined, evenly, when the talk has more of them than a report holds. */
function timelineOf(
  store: RoomStore,
  startedAt: number,
  until: number,
): Pick<RoomReport, 'stepSeconds' | 'timeline'> {
  const first = Math.floor(startedAt / LIMITS.reportWindowMs);
  const last = Math.max(first, Math.floor(until / LIMITS.reportWindowMs));
  const group = Math.ceil((last - first + 1) / LIMITS.reportPoints);
  const reactions = new Map(store.reactionsByWindow().map((row) => [row.bucket, row.count]));
  const presence = new Map(store.presenceWindows().map((row) => [row.bucket, row]));

  const timeline: ReportPoint[] = [];
  // Presence is only written when it changes: a quiet window has what the one before left.
  let carried = 0;
  for (let start = first; start <= last; start += group) {
    const point = { t: (start - first) * WINDOW_SECONDS, reactions: 0, connected: 0 };
    for (let bucket = start; bucket < start + group && bucket <= last; bucket += 1) {
      const seen = presence.get(bucket);
      point.reactions += reactions.get(bucket) ?? 0;
      point.connected = Math.max(point.connected, carried, seen?.connected ?? 0);
      carried = seen?.last ?? carried;
    }
    timeline.push(point);
  }
  return { stepSeconds: group * WINDOW_SECONDS, timeline };
}

/** The clocks of the slides must already be stopped. */
export function buildReport(
  store: RoomStore,
  deck: RoomDeck,
  state: RoomState,
  until: number,
): RoomReport {
  const times = new Map(store.slideTimes().map((row) => [row.n, row]));
  const reactions = new Map(store.reactionsBySlide().map((row) => [row.slide, row.count]));
  const clicks = new Map(store.clicksByLink().map((row) => [row.linkId, row.clicks]));

  const links: ReportLink[] = deck.links.map(({ id, slide, label }) => ({
    id,
    slide,
    label,
    clicks: clicks.get(id) ?? 0,
  }));
  const slides: ReportSlide[] = deck.slides.map(({ n }) => ({
    n,
    enteredAt: times.get(n)?.firstAt ?? null,
    seconds: Math.round((times.get(n)?.ms ?? 0) / 1000),
    reactions: reactions.get(n) ?? 0,
    clicks: links.reduce((total, link) => total + (link.slide === n ? link.clicks : 0), 0),
  }));

  return {
    startedAt: state.startedAt,
    ...timelineOf(store, state.startedAt, until),
    slides,
    links,
  };
}
