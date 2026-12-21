import type { RoomSummary } from '@slidezap/protocol';

export interface Bar {
  label: string;
  clicks: number;
  /** Width against the most opened link, from 0 to 1. */
  share: number;
}

export function linkBars(topLinks: RoomSummary['topLinks']): Bar[] {
  const sorted = [...topLinks]
    .filter((link) => link.clicks > 0)
    .sort((a, b) => b.clicks - a.clicks);
  const most = sorted[0]?.clicks ?? 0;
  return sorted.map((link) => ({ ...link, share: link.clicks / most }));
}

/** The last poll of the talk that got any vote, and how many had votes. */
export function lastPoll(polls: RoomSummary['polls']) {
  const voted = polls.filter((poll) => poll.up + poll.down > 0);
  const last = voted[voted.length - 1];
  return last ? { up: last.up, down: last.down, count: voted.length } : null;
}
