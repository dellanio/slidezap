/**
 * Where the big screen stands with its room, and whose slide wins when the two meet again. A
 * screen that could not reach the room keeps what is on its wall and tells the room.
 */
import type { ScreenMessage } from '@slidezap/protocol';
import type { Phase } from '../rt/types.ts';
import { disconnected, onConnected, settle, type LocalStage, type RoomStage } from './local.ts';

/** `never` connected; `live`; or `away`, on its own. */
export type Link = 'never' | 'live' | 'away';

export interface Standing {
  link: Link;
  local: LocalStage;
}

/** Keeps the slide on the wall until the room is reached again. */
export function goAway({ link, local }: Standing, wall: RoomStage): Standing {
  return link === 'away' ? { link, local } : { link: 'away', local: disconnected(local, wall) };
}

/**
 * Call on each change of phase or of the state of the room. `room` is what the server last said;
 * `kept` is what a reloaded page remembers until the server answers.
 */
export function followRoom(
  standing: Standing,
  phase: Phase,
  room: RoomStage | null,
  kept: RoomStage | null,
  cachedSlides: number,
): Standing & { messages: ScreenMessage[]; reconnected: boolean } {
  const same = { ...standing, messages: [], reconnected: false };
  if (phase === 'live' && room) {
    if (standing.link === 'live') return { ...same, local: settle(standing.local, room) };
    const reconnected = standing.link === 'away';
    const result = onConnected(standing.local, room, reconnected, cachedSlides);
    return { link: 'live', local: result.local, messages: result.messages, reconnected };
  }
  const wall = room ?? kept;
  if (phase === 'reconnecting' && wall) return { ...same, ...goAway(standing, wall) };
  return same;
}
