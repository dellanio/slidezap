/**
 * What the big screen shows. Its own keys act at once, with or without a connection; when the
 * connection comes back the screen wins: it tells the room which slide it is on.
 */
import type { ScreenMessage, StageCommand } from '@slidezap/protocol';
import { clampSlide, holdAt, settleHold, type Hold } from './hold.ts';
import type { StageAction } from './keys.ts';

export interface RoomStage {
  slide: number;
  totalSlides: number;
  blackout: boolean;
}

export interface LocalStage {
  hold: Hold | null;
  blackout: boolean | null;
}

export const initialLocal: LocalStage = { hold: null, blackout: null };

export function shownStage(
  local: LocalStage,
  room: RoomStage,
): { slide: number; blackout: boolean } {
  return {
    slide: local.hold?.target ?? room.slide,
    blackout: local.blackout ?? room.blackout,
  };
}

export function isPending(local: LocalStage): boolean {
  return local.hold !== null || local.blackout !== null;
}

/** The command for the room and what the screen shows meanwhile. */
export function press(
  local: LocalStage,
  action: StageAction,
  room: RoomStage,
): { local: LocalStage; command: StageCommand | null } {
  // The room owns the clock of the timer: there is nothing to do with it locally.
  if (action === 'timerReset') return { local, command: { type: 'timerReset' } };

  const shown = shownStage(local, room);
  if (action === 'blackout') {
    const on = !shown.blackout;
    return { local: { ...local, blackout: on }, command: { type: 'blackout', on } };
  }

  const step = { next: shown.slide + 1, prev: shown.slide - 1, first: 1, last: room.totalSlides };
  const target = clampSlide(step[action], room.totalSlides);
  if (target === shown.slide) return { local, command: null };
  const command: StageCommand =
    action === 'next' || action === 'prev'
      ? { type: 'nav', dir: action }
      : { type: 'goto', slide: target };
  return { local: { ...local, hold: holdAt(local.hold, room.slide, target) }, command };
}

/** Call with every state the room sends. */
export function settle(local: LocalStage, room: RoomStage): LocalStage {
  const hold = settleHold(local.hold, room.slide);
  const blackout = local.blackout === room.blackout ? null : local.blackout;
  return hold === local.hold && blackout === local.blackout ? local : { hold, blackout };
}

/** The connection dropped: keep what is on the wall, whatever the next snapshot says. */
export function disconnected(local: LocalStage, room: RoomStage): LocalStage {
  const { slide } = shownStage(local, room);
  return { ...local, hold: holdAt(local.hold, room.slide, slide) };
}

/**
 * What to send once connected. After a reconnection `ready` carries the slide on the wall, and
 * the room adopts it.
 */
export function onConnected(
  local: LocalStage,
  room: RoomStage,
  reconnected: boolean,
  cachedSlides: number,
): { local: LocalStage; messages: ScreenMessage[] } {
  if (!reconnected) {
    return { local: initialLocal, messages: [{ type: 'ready', cachedSlides }] };
  }
  const offlineSlide = clampSlide(shownStage(local, room).slide, room.totalSlides);
  const messages: ScreenMessage[] = [{ type: 'ready', cachedSlides, offlineSlide }];
  if (local.blackout !== null && local.blackout !== room.blackout) {
    messages.push({ type: 'blackout', on: local.blackout });
  }
  const hold = offlineSlide === room.slide ? null : holdAt(null, room.slide, offlineSlide);
  return {
    local: settle({ hold, blackout: local.blackout }, room),
    messages,
  };
}
