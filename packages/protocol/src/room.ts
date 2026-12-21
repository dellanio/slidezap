import { LIMITS } from './limits.js';
import type { Effect, RoomCommand, RoomDeck, RoomState, VoteChoice } from './types.js';

export interface RoomInit {
  code: string;
  publicUrl: string;
  now: number;
}

export interface CommandContext {
  now: number;
}

export interface CommandResult {
  state: RoomState;
  effects: Effect[];
}

export function createRoomState(deck: RoomDeck, { code, publicUrl, now }: RoomInit): RoomState {
  return {
    code,
    status: 'live',
    slide: 1,
    totalSlides: deck.slides.length,
    maxSlideReached: 1,
    withheld: [],
    shareOn: true,
    blackout: false,
    qrExpanded: false,
    startedAt: now,
    timerStartedAt: now,
    poll: null,
    nextPollId: 1,
    publicUrl,
    endedAt: null,
    linksUntil: null,
  };
}

/** Pure. When nothing changes, the very same state object comes back with no effects. */
export function applyCommand(
  state: RoomState,
  command: RoomCommand,
  ctx: CommandContext,
): CommandResult {
  if (state.status === 'ended') return unchanged(state);
  switch (command.type) {
    case 'nav':
      return goTo(state, state.slide + (command.dir === 'next' ? 1 : -1));
    case 'goto':
      return goTo(state, command.slide);
    case 'blackout':
      return state.blackout === command.on
        ? unchanged(state)
        : flushNow({ ...state, blackout: command.on });
    case 'qrExpand':
      return state.qrExpanded === command.on
        ? unchanged(state)
        : flushNow({ ...state, qrExpanded: command.on });
    case 'timerReset':
      return state.timerStartedAt === ctx.now
        ? unchanged(state)
        : flushNow({ ...state, timerStartedAt: ctx.now });
    case 'share':
      return setShare(state, command.on);
    case 'poll':
      return command.open ? openPoll(state) : closePoll(state);
    case 'vote':
      return vote(state, command.choice, command.previous);
    case 'end':
      return end(state, ctx.now);
  }
}

function unchanged(state: RoomState): CommandResult {
  return { state, effects: [] };
}

function flushNow(state: RoomState, effects: Effect[] = []): CommandResult {
  return { state, effects: [...effects, { type: 'flush', immediate: true }] };
}

function goTo(state: RoomState, target: number): CommandResult {
  if (!Number.isFinite(target)) return unchanged(state);
  const slide = Math.min(Math.max(Math.trunc(target), 1), state.totalSlides);
  if (slide === state.slide) return unchanged(state);

  const maxSlideReached = Math.max(state.maxSlideReached, slide);
  let { withheld } = state;
  if (state.shareOn) {
    withheld = without(withheld, slide);
  } else if (maxSlideReached > state.maxSlideReached) {
    const fresh = Array.from(
      { length: maxSlideReached - state.maxSlideReached },
      (_, i) => state.maxSlideReached + 1 + i,
    );
    withheld = [...withheld, ...fresh];
  }
  return flushNow({ ...state, slide, maxSlideReached, withheld }, [
    { type: 'slideChanged', from: state.slide, to: slide },
  ]);
}

function without(slides: number[], slide: number): number[] {
  return slides.includes(slide) ? slides.filter((n) => n !== slide) : slides;
}

function setShare(state: RoomState, on: boolean): CommandResult {
  if (state.shareOn === on) return unchanged(state);
  const withheld = on ? without(state.withheld, state.slide) : state.withheld;
  return flushNow({ ...state, shareOn: on, withheld });
}

function closedPollEffects(state: RoomState): Effect[] {
  return state.poll?.open ? [{ type: 'pollClosed', pollId: state.poll.id }] : [];
}

function openPoll(state: RoomState): CommandResult {
  const poll = { id: state.nextPollId, slide: state.slide, open: true, up: 0, down: 0 };
  return flushNow({ ...state, poll, nextPollId: state.nextPollId + 1 }, [
    ...closedPollEffects(state),
    { type: 'pollOpened', pollId: poll.id, slide: poll.slide },
  ]);
}

function closePoll(state: RoomState): CommandResult {
  if (!state.poll?.open) return unchanged(state);
  return flushNow({ ...state, poll: { ...state.poll, open: false } }, closedPollEffects(state));
}

function vote(state: RoomState, choice: VoteChoice, previous: VoteChoice | null): CommandResult {
  if (!state.poll?.open || choice === previous) return unchanged(state);
  const poll = { ...state.poll };
  if (previous !== null) poll[previous] = Math.max(0, poll[previous] - 1);
  poll[choice] += 1;
  return { state: { ...state, poll }, effects: [{ type: 'flush', immediate: false }] };
}

function end(state: RoomState, now: number): CommandResult {
  return flushNow(
    {
      ...state,
      status: 'ended',
      endedAt: now,
      linksUntil: now + LIMITS.linksPageMs,
      poll: state.poll && { ...state.poll, open: false },
      blackout: false,
      qrExpanded: false,
    },
    [...closedPollEffects(state), { type: 'ended' }],
  );
}
