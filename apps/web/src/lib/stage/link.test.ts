import { describe, expect, it } from 'vitest';
import { followRoom, goAway, type Standing } from './link.ts';
import { initialLocal, press, shownStage, type RoomStage } from './local.ts';

const room = (slide: number, blackout = false): RoomStage => ({
  slide,
  totalSlides: 10,
  blackout,
});
const start: Standing = { link: 'never', local: initialLocal };

/** The screen on slide `at` loses the room and moves on by one. */
function offlineFrom(at: number): Standing {
  const live = followRoom(start, 'live', room(at), null, 0);
  const lost = followRoom(live, 'reconnecting', room(at), null, 0);
  return { link: lost.link, local: press(lost.local, 'next', room(at)).local };
}

describe('whose slide wins', () => {
  it('takes the slide of the room on a first connection', () => {
    const result = followRoom(start, 'live', room(4), null, 2);
    expect(result).toMatchObject({ link: 'live', local: initialLocal, reconnected: false });
    expect(result.messages).toEqual([{ type: 'ready', cachedSlides: 2 }]);
  });

  it('takes the slide of the screen when it comes back', () => {
    const result = followRoom(offlineFrom(3), 'live', room(7), null, 10);
    expect(result.reconnected).toBe(true);
    expect(result.messages).toEqual([{ type: 'ready', cachedSlides: 10, offlineSlide: 4 }]);
    expect(shownStage(result.local, room(7)).slide).toBe(4);
  });

  it('holds what a reloaded page remembers while the room cannot be reached', () => {
    const lost = followRoom(start, 'reconnecting', null, room(5, true), 0);
    expect(lost.link).toBe('away');
    const back = followRoom(lost, 'live', room(8), room(5, true), 6);
    expect(back.messages[0]).toMatchObject({ offlineSlide: 5 });
  });

  it('drops the memory of a reloaded page that was in step, when the room answers at once', () => {
    const result = followRoom(start, 'live', room(8), room(5), 6);
    expect(shownStage(result.local, room(8)).slide).toBe(8);
    expect(result.messages).toEqual([{ type: 'ready', cachedSlides: 6 }]);
  });

  it('waits while there is nothing to hold, or still connecting', () => {
    expect(followRoom(start, 'reconnecting', null, null, 0)).toMatchObject(start);
    expect(followRoom(start, 'connecting', null, room(5), 0)).toMatchObject(start);
  });

  it('counts a key pressed before the room answers', () => {
    const away = goAway(start, room(5));
    const local = press(away.local, 'next', room(5)).local;
    const result = followRoom({ link: away.link, local }, 'live', room(2), room(5), 0);
    expect(result.messages[0]).toMatchObject({ offlineSlide: 6 });
  });

  it('holds the slide only once per absence', () => {
    const away = offlineFrom(3);
    expect(goAway(away, room(9))).toEqual(away);
  });
});
