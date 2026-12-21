/** What the dashboard says about each presentation and about past talks. */
import type { Deck, RoomListItem, RoomSummary } from '@slidezap/protocol';

export type DeckStatus =
  { kind: 'incomplete' | 'purged' | 'unused' } | { kind: 'used'; at: number };

export function deckStatus(deck: Deck, rooms: readonly RoomListItem[]): DeckStatus {
  if (deck.imagesState === 'uploading') return { kind: 'incomplete' };
  if (deck.imagesState === 'purged') return { kind: 'purged' };
  const talks = rooms.filter((room) => room.deckId === deck.id).map((room) => room.createdAt);
  return talks.length > 0 ? { kind: 'used', at: Math.max(...talks) } : { kind: 'unused' };
}

export type EndedTalk = RoomListItem & { summary: RoomSummary };

/** The talk that ended last, among those with a summary. */
export function lastTalk(rooms: readonly RoomListItem[]): EndedTalk | null {
  return (
    rooms
      .filter((room): room is EndedTalk => room.status === 'ended' && room.summary !== null)
      .sort((a, b) => (b.endedAt ?? b.createdAt) - (a.endedAt ?? a.createdAt))[0] ?? null
  );
}
