import { describe, expect, it } from 'vitest';
import {
  disconnected,
  initialLocal,
  isPending,
  onConnected,
  press,
  settle,
  shownStage,
  type LocalStage,
  type RoomStage,
} from './local.ts';

const room: RoomStage = { slide: 3, totalSlides: 10, blackout: false };
const shown = (local: LocalStage, at = room) => shownStage(local, at).slide;

describe('keys of the big screen', () => {
  it('shows the new slide at once and asks the room for it', () => {
    const { local, command } = press(initialLocal, 'next', room);
    expect(command).toEqual({ type: 'nav', dir: 'next' });
    expect(shown(local)).toBe(4);
    expect(settle(local, { ...room, slide: 4 })).toEqual(initialLocal);
  });

  it('goes to the first and the last slide', () => {
    expect(press(initialLocal, 'first', room).command).toEqual({ type: 'goto', slide: 1 });
    expect(press(initialLocal, 'last', room).command).toEqual({ type: 'goto', slide: 10 });
  });

  it('does nothing beyond either end', () => {
    const end = { ...room, slide: 10 };
    expect(press(initialLocal, 'next', end)).toEqual({ local: initialLocal, command: null });
    expect(press(initialLocal, 'prev', { ...room, slide: 1 }).command).toBeNull();
  });

  it('toggles the black screen from what is on the wall', () => {
    const first = press(initialLocal, 'blackout', room);
    expect(first.command).toEqual({ type: 'blackout', on: true });
    const second = press(first.local, 'blackout', room);
    expect(second.command).toEqual({ type: 'blackout', on: false });
  });

  it('leaves the timer to the room', () => {
    expect(press(initialLocal, 'timerReset', room)).toEqual({
      local: initialLocal,
      command: { type: 'timerReset' },
    });
  });
});

describe('without a connection', () => {
  function offline(...actions: ('next' | 'prev' | 'blackout')[]): LocalStage {
    return actions.reduce(
      (local, action) => press(local, action, room).local,
      disconnected(initialLocal, room),
    );
  }

  it('keeps navigating on the screen itself', () => {
    expect(shown(offline('next', 'next', 'next'))).toBe(6);
    expect(shown(offline('prev'))).toBe(2);
  });

  it('greets the room on the first connection without a slide of its own', () => {
    expect(onConnected(initialLocal, room, false, 0).messages).toEqual([
      { type: 'ready', cachedSlides: 0 },
    ]);
  });

  it('sends its slide on the way back, and it wins', () => {
    // The remote moved the room to slide 8 while the screen was away.
    const after = { ...room, slide: 8 };
    const { local, messages } = onConnected(offline('next', 'next'), after, true, 0);
    expect(messages).toEqual([{ type: 'ready', cachedSlides: 0, offlineSlide: 5 }]);
    expect(shown(local, after)).toBe(5);
    expect(settle(local, { ...room, slide: 5 })).toEqual(initialLocal);
  });

  it('sends the slide on the wall even if no key was pressed', () => {
    const after = { ...room, slide: 8 };
    const { local, messages } = onConnected(offline(), after, true, 0);
    expect(messages).toEqual([{ type: 'ready', cachedSlides: 0, offlineSlide: 3 }]);
    expect(shown(local, after)).toBe(3);
  });

  it('brings the black screen along', () => {
    const { messages } = onConnected(offline('blackout'), room, true, 0);
    expect(messages).toEqual([
      { type: 'ready', cachedSlides: 0, offlineSlide: 3 },
      { type: 'blackout', on: true },
    ]);
  });

  it('has nothing pending when both sides already agree', () => {
    const { local } = onConnected(offline(), room, true, 0);
    expect(isPending(local)).toBe(false);
  });
});
