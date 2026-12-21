import type { RoomDeck, RoomReport, RoomState, RoomSummary } from '@slidezap/protocol';
import type { RoomStore } from './store.js';

const TOP_LINKS = 10;
const MINUTE = 60_000;
const RETRY_MS = [1 * MINUTE, 5 * MINUTE, 30 * MINUTE];
const LATER_RETRY_MS = 6 * 60 * MINUTE;

export interface SummaryInput {
  roomId: string;
  ownerUid: string;
  code: string;
  summary: RoomSummary;
  /** Absent for a room that ended before reports were kept. */
  full?: RoomReport;
  endedAt: number;
  linksUntil: number;
}

/** Where the summary of a finished talk is kept. Saving the same room twice must be harmless. */
export interface SummarySink {
  save(input: SummaryInput): Promise<void>;
}

/** How long to wait after the given number of failed attempts, at least one. */
export function retryDelay(failures: number): number {
  return RETRY_MS[failures - 1] ?? LATER_RETRY_MS;
}

/** `until` is when the talk stopped, which for a forgotten room is before it ended. */
export function buildSummary(
  store: RoomStore,
  deck: RoomDeck,
  state: RoomState,
  until: number,
): RoomSummary {
  const uniqueDevices = store.participantCount();
  const reactions = store.reactionTotals();
  const labels = new Map(deck.links.map((link) => [link.id, link.label]));
  return {
    uniqueDevices,
    peak: store.peakPresence(),
    openedLinkPct: uniqueDevices ? Math.round((100 * store.clickerCount()) / uniqueDevices) : 0,
    reactionsTotal: reactions.reduce((total, { count }) => total + count, 0),
    reactionsByKind: Object.fromEntries(reactions.map(({ kind, count }) => [kind, count])),
    polls: store.pollResults(),
    topLinks: store
      .clicksByLink()
      .slice(0, TOP_LINKS)
      .map(({ linkId, clicks }) => ({ label: labels.get(linkId) ?? '', clicks })),
    durationMin: Math.round((until - state.startedAt) / MINUTE),
  };
}
