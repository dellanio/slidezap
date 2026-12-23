import {
  applyCommand,
  CLOSE,
  createRoomState,
  LIMITS,
  ROOM_CEILINGS,
  SCREEN_SILENCE_MS,
  takeTokens,
  type Metrics,
  type PointerMessage,
  type ReactionKind,
  type RoomCommand,
  type RoomDeck,
  type RoomSummary,
  type TokenBucket,
  type VoteChoice,
} from '@slidezap/protocol';
import { Activity } from './activity.js';
import { SlidePush, visibleImage, type LoadImage } from './images.js';
import { Outbox, type OutboxSource } from './outbox.js';
import { RoomQuiz } from './quiz.js';
import { defaultLimits, Roster, type RoomLimits } from './roster.js';
import type { RoomCreateInput } from './rpc.js';
import { attachmentOf, broadcast, close, openSockets } from './sockets.js';
import { buildReport } from './report.js';
import { RoomStore, type RoomRecord } from './store.js';
import { buildSummary } from './summary.js';
import { Tally } from './tally.js';
import { Timers } from './timers.js';
import { UsageMeter } from './usage.js';
import { quotaStub } from '../quota/client.js';
import type { Env } from '../env.js';

const REACTION_RATE = { burst: LIMITS.reactionBurst, refillMs: LIMITS.reactionRefillMs };
const POINTER_RATE = { burst: 3, refillMs: 1000 / LIMITS.pointersPerSecond };
const VOTE_RATE = { burst: ROOM_CEILINGS.voteBurst, refillMs: ROOM_CEILINGS.voteRefillMs };
/** Allowances kept for HTTP devices; past this the map starts over. */
const HTTP_BUCKETS_MAX = 500;

export type Lookup = { ok: true; record: RoomRecord } | { ok: false; code: 'not_found' | 'gone' };

export interface MyVote {
  pollId: number;
  choice: VoteChoice | null;
}

export interface VoteOutcome {
  /** The vote that stands. */
  mine: MyVote;
  /** True when a ceiling kept an open poll from taking the choice. */
  refused: boolean;
}

/** The talk itself: applies commands and audience actions on top of storage and sockets. */
export class LiveRoom implements OutboxSource {
  readonly store: RoomStore;
  readonly timers: Timers;
  readonly outbox: Outbox;
  readonly tally: Tally;
  readonly images: SlidePush;
  readonly usage: UsageMeter;
  readonly quiz: RoomQuiz;
  readonly activity = new Activity();
  /** Replaceable, so tests can lower the ceilings. */
  readonly limits: RoomLimits = defaultLimits();
  readonly roster: Roster;
  /** How often each device has written its vote lately. Losing it on a restart costs nothing. */
  readonly #voteBuckets = new Map<string, TokenBucket>();
  readonly #ctx: DurableObjectState;
  #record: RoomRecord | null = null;
  #deck: RoomDeck | null = null;
  readonly #httpBuckets = new Map<string, TokenBucket>();
  #pointerBucket: TokenBucket | null = null;

  constructor(ctx: DurableObjectState, env: Env, load: LoadImage, pushImages: boolean) {
    this.#ctx = ctx;
    this.store = new RoomStore(ctx.storage);
    this.roster = new Roster(this.store, this.limits);
    this.timers = new Timers(ctx.storage, this.store);
    this.outbox = new Outbox(ctx, this);
    this.tally = new Tally(this.store);
    this.images = new SlidePush(ctx, this, load, pushImages);
    this.usage = new UsageMeter(ctx, this.store, (spent) => quotaStub(env).add(spent));
    this.quiz = new RoomQuiz(ctx, this);
  }

  // ------------------------------------------------------------ loading

  record(): RoomRecord | null {
    if (this.#record) return this.#record;
    if (!this.store.hasSchema()) return null;
    this.#record = this.store.record();
    if (this.#record) this.#recover(this.#record);
    return this.#record;
  }

  /** `gone` also covers a links page past its date whose alarm has not run yet. */
  lookup(now: number): Lookup {
    const record = this.record();
    if (!record) return { ok: false, code: this.store.isGone() ? 'gone' : 'not_found' };
    const { linksUntil } = record.state;
    if (linksUntil !== null && now >= linksUntil) return { ok: false, code: 'gone' };
    return { ok: true, record };
  }

  deck(): RoomDeck {
    this.#deck ??= this.store.deck();
    if (!this.#deck) throw new Error('room without a deck');
    return this.#deck;
  }

  save(record: RoomRecord): void {
    this.store.saveRecord(record);
  }

  imagesOverSocket(): boolean {
    return this.images.enabled;
  }

  /** After a restart: the votes table is the truth, and unsent changes still have to go out. */
  #recover(record: RoomRecord): void {
    const { poll } = record.state;
    if (poll) {
      const counts = this.store.voteCounts(poll.id);
      if (counts.up !== poll.up || counts.down !== poll.down) {
        this.outbox.hold(record);
        record.state = { ...record.state, poll: { ...poll, ...counts } };
        this.save(record);
      }
    }
    if (Object.keys(record.sent).length > 0) this.outbox.schedule();
  }

  // ------------------------------------------------------------ lifecycle

  /** The schema must exist and the code must be free. */
  create({ roomId, ownerUid, code, publicUrl, deck }: RoomCreateInput, now: number): void {
    this.reset();
    this.store.clearGone();
    this.store.saveDeck(deck);
    const state = createRoomState(deck, { code, publicUrl, now });
    this.save({ roomId, ownerUid, state, sent: {}, seq: { audience: 0, screen: 0, remote: 0 } });
    this.store.enterSlide(state.slide, now);
  }

  /**
   * Freezes the numbers, says goodbye to everyone and leaves the links page behind. `forgotten`
   * is a room ending by itself: the talk stopped at the last thing recorded, not now.
   */
  async end(now: number, forgotten = false): Promise<RoomSummary> {
    const record = this.record();
    if (!record) throw new Error('no room to end');
    const stored = this.store.summary();
    if (record.state.status === 'ended' && stored) return stored.summary;

    this.tally.flush();
    const until = forgotten ? (this.store.lastActivity() ?? record.state.startedAt) : now;
    this.outbox.stop();
    this.apply({ type: 'end' }, now);

    const { state } = record;
    const linksUntil = state.linksUntil ?? now + LIMITS.linksPageMs;
    broadcast(openSockets(this.#ctx, 'audience'), { type: 'ended', linksUntil });
    for (const ws of openSockets(this.#ctx)) close(ws, CLOSE.ended);
    this.activity.reset();
    this.store.clearCredentials();

    this.store.closeSlides(until);
    const quiz = this.quiz.finish(now);
    const report = buildReport(this.store, this.deck(), state, until);
    this.store.saveReport({ ...report, ...(quiz && { quiz }) });
    const summary = buildSummary(this.store, this.deck(), state, until);
    this.store.saveSummary({ summary, failures: 0, saved: false });
    // Speaker notes and the text of the slides have no use once the talk is over, so the links
    // page does not keep them.
    const { phone: _phone, ...kept } = this.deck();
    this.#deck = { ...kept, notes: {} };
    this.store.saveDeck(this.#deck);
    await this.timers.clear('idle');
    await this.timers.set('links', linksUntil);
    this.usage.flush(now, true);
    return summary;
  }

  /**
   * After a rehearsal: forgets every number. The slide, the released links and everyone
   * connected stay as they are, and count from this moment.
   */
  resetMetrics(now: number): void {
    const record = this.record();
    if (!record) return;
    this.tally.reset();
    this.activity.forgetReactions();
    this.store.clearMetrics();
    this.quiz.reset();
    this.store.enterSlide(record.state.slide, now);
    const devices = this.#devices(now);
    // Its table was just emptied: the ceilings of the room start over with it.
    this.roster.reset();
    for (const pid of devices) this.roster.admit(pid, now);
    this.#voteBuckets.clear();
    record.voteChanges = 0;
    this.tally.notePresence(devices.size, now);
    this.tally.flush();

    // The rehearsal poll goes too; its id is not used again.
    this.outbox.hold(record);
    record.state = { ...record.state, startedAt: now, poll: null };
    this.outbox.flush(record);
    this.save(record);
    this.outbox.metricsChanged();
  }

  async erase(): Promise<void> {
    for (const ws of openSockets(this.#ctx)) close(ws, CLOSE.notFound);
    this.reset();
    await this.store.erase();
  }

  reset(): void {
    this.#record = null;
    this.#deck = null;
    this.outbox.stop();
    this.quiz.forget();
    this.images.reset();
    this.tally.reset();
    this.activity.reset();
    this.usage.reset();
    this.timers.reset();
    this.roster.reset();
    this.#voteBuckets.clear();
    this.#httpBuckets.clear();
    this.#pointerBucket = null;
  }

  // ------------------------------------------------------------ commands

  apply(command: RoomCommand, now: number): void {
    const record = this.record();
    if (!record) return;
    const { state, effects } = applyCommand(record.state, command, { now });
    if (state === record.state) return;

    for (const effect of effects) {
      if (effect.type === 'slideChanged') this.store.enterSlide(effect.to, now);
    }
    const imageBefore = this.images.enabled ? visibleImage(record.state, this.deck()) : null;
    this.outbox.hold(record);
    const shown = record.state.maxSlideReached;
    record.state = state;
    // Every phone in the room fetches the image of a slide it sees for the first time.
    if (state.maxSlideReached > shown) this.usage.worker(this.#connected(now));
    let immediate = false;
    for (const effect of effects) {
      if (effect.type === 'flush') immediate ||= effect.immediate;
      if (effect.type === 'pollOpened') {
        this.store.openPoll(effect.pollId, effect.slide, now);
        record.voteChanges = 0;
        this.#voteBuckets.clear();
      }
      if (effect.type === 'pollClosed') this.store.closePoll(effect.pollId, now);
    }
    if (immediate) this.outbox.flush(record);
    else this.outbox.schedule();
    // A vote is already in its own table, which is what a restart counts from. The score is
    // saved once by the batch turn, however many votes it gathered.
    if (command.type !== 'vote') this.save(record);
    // After the delta, so that a phone knows the slide before its image arrives.
    if (this.images.enabled && visibleImage(state, this.deck()) !== imageBefore) {
      this.#ctx.waitUntil(this.images.changed());
    }
  }

  /** One vote per device, changeable while the poll is open. Null when there is no poll. */
  vote(pid: string, choice: VoteChoice, now: number): VoteOutcome | null {
    const record = this.record();
    const poll = record?.state.poll;
    if (!record || !poll) return null;
    const previous = this.store.vote(poll.id, pid);
    const standing = { mine: { pollId: poll.id, choice: previous }, refused: false };
    if (!poll.open || previous === choice) return standing;
    if (!this.counts(pid, now) || !this.#mayWriteVote(record, pid, previous, now)) {
      return { ...standing, refused: true };
    }
    this.store.putVote(poll.id, pid, choice);
    this.apply({ type: 'vote', choice, previous }, now);
    return { mine: { pollId: poll.id, choice }, refused: false };
  }

  /** Spends the allowance of the device and, for a change of mind, that of the poll. */
  #mayWriteVote(
    record: RoomRecord,
    pid: string,
    previous: VoteChoice | null,
    now: number,
  ): boolean {
    const changes = record.voteChanges ?? 0;
    if (previous && changes >= this.limits.voteChangesPerPoll) return false;
    const taken = takeTokens(this.#voteBuckets.get(pid) ?? null, 1, now, VOTE_RATE);
    if (taken.granted === 0) return false;
    this.#voteBuckets.set(pid, taken.bucket);
    if (previous) record.voteChanges = changes + 1;
    return true;
  }

  myVote(pid: string): MyVote | null {
    const poll = this.record()?.state.poll;
    return poll ? { pollId: poll.id, choice: this.store.vote(poll.id, pid) } : null;
  }

  /** Returns the allowance left to this device. */
  react(
    kind: ReactionKind,
    count: number,
    bucket: TokenBucket | null,
    now: number,
  ): TokenBucket | null {
    const record = this.record();
    if (!record || !this.deck().reactions.includes(kind)) return bucket;
    const taken = takeTokens(bucket, count, now, REACTION_RATE);
    if (taken.granted > 0) {
      this.tally.addReaction(record.state.slide, kind, taken.granted, now);
      this.outbox.addBurst(kind, taken.granted);
      this.activity.addReactions(taken.granted, now);
      this.watchReactionDecay();
      this.outbox.metricsChanged();
    }
    return taken.bucket;
  }

  reactOverHttp(pid: string, kind: ReactionKind, count: number, now: number): void {
    if (this.#httpBuckets.size >= HTTP_BUCKETS_MAX) this.#httpBuckets.clear();
    const bucket = this.react(kind, count, this.#httpBuckets.get(pid) ?? null, now);
    if (bucket) this.#httpBuckets.set(pid, bucket);
  }

  watchReactionDecay(): void {
    if (openSockets(this.#ctx, 'remote').length === 0) return;
    this.activity.watchDecay(() => this.outbox.metricsChanged());
  }

  /** Only links already shown count, once per device. */
  click(pid: string, linkId: string): void {
    const record = this.record();
    const link = this.deck().links.find((candidate) => candidate.id === linkId);
    if (record && link && link.slide <= record.state.maxSlideReached) {
      this.store.addClick(linkId, pid);
    }
  }

  /** To the screen only, about 20 moves a second, never stored. */
  point(message: PointerMessage, now: number): void {
    if (!('off' in message) && !message.tap) {
      const taken = takeTokens(this.#pointerBucket, 1, now, POINTER_RATE);
      this.#pointerBucket = taken.bucket;
      if (taken.granted === 0) return;
    }
    broadcast(openSockets(this.#ctx, 'screen'), message);
  }

  // ------------------------------------------------------------ presence

  /**
   * A device that says who it is. A new one fetches the image on screen. False when the room is
   * at a ceiling and this one is left out of the numbers.
   */
  see(pid: string, now: number): boolean {
    const seen = this.roster.admit(pid, now);
    if (seen === 'joined') this.usage.worker(1);
    return seen !== 'refused';
  }

  /** True when what this device does is counted. One left out before may get in now. */
  counts(pid: string, now: number): boolean {
    if (this.roster.has(pid)) return true;
    if (!this.see(pid, now)) return false;
    this.presenceChanged(now);
    return true;
  }

  /** `leaving` is a socket that is closing and may still look open. */
  presenceChanged(now: number, leaving?: WebSocket): void {
    this.tally.notePresence(this.#connected(now, leaving), now);
    this.outbox.metricsChanged();
  }

  metrics(now: number): Metrics {
    return {
      connected: this.#connected(now),
      reactions10s: this.activity.reactions10s(now),
      screenOnline: this.#screenOnline(now),
      screenPaired: this.store.tokenHashes('screen').length > 0,
    };
  }

  #connected(now: number, leaving?: WebSocket): number {
    return this.#devices(now, leaving).size;
  }

  /**
   * Devices in the audience, on a socket or on the HTTP fallback. Each counts once, and only
   * after `hello`: an anonymous socket may be a reconnection of a device already counted.
   */
  #devices(now: number, leaving?: WebSocket): Set<string> {
    const devices = new Set<string>();
    for (const pid of this.activity.httpDevices(now)) {
      if (this.roster.has(pid)) devices.add(pid);
    }
    for (const ws of openSockets(this.#ctx, 'audience')) {
      const { pid } = attachmentOf(ws);
      if (pid && ws !== leaving && this.roster.has(pid)) devices.add(pid);
    }
    return devices;
  }

  #screenOnline(now: number): boolean {
    return openSockets(this.#ctx, 'screen').some((ws) => {
      const pinged = this.#ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
      return now - Math.max(attachmentOf(ws).seenAt, pinged) <= SCREEN_SILENCE_MS;
    });
  }
}
