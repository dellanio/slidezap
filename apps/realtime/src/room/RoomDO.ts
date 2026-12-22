import {
  CLOSE,
  LIMITS,
  ROOM_CEILINGS,
  PING,
  PONG,
  viewFor,
  type CloseCode,
  type ErrorCode,
  type FlagReason,
  type PairKind,
  type ReactionKind,
  type Role,
  type RoomSummary,
  type VoteChoice,
} from '@slidezap/protocol';
import { imagesOverSocket, type Env } from '../env.js';
import { cookieName, readCookie } from '../lib/cookies.js';
import { randomSecret, sha256Hex } from '../lib/crypto.js';
import { SqliteObject, type Migrations } from '../lib/migrate.js';
import type { SlidePush } from './images.js';
import { LiveRoom } from './live.js';
import { handleMessage } from './messages.js';
import { deviceStatus, holdsToken, newSecret, redeem } from './pairing.js';
import { QUIZ_TABLES } from './quizStore.js';
import type {
  AudienceSnapshot,
  Result,
  RoomCreateInput,
  RoomLiveStatus,
  RoomOutcome,
  RoomRpc,
} from './rpc.js';
import { attachmentOf, close, newAttachment, openSockets, rejectSocket } from './sockets.js';
import { createSummarySink } from './sink.js';
import type { RoomLimits } from './roster.js';
import type { RoomRecord } from './store.js';
import { retryDelay, type SummarySink } from './summary.js';

/** Times are epoch milliseconds; `bucket` is time in 10 s windows. */
const MIGRATIONS: Migrations = [
  [
    'CREATE TABLE room (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT, seq INTEGER)',
    'CREATE TABLE deck (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT)',
    'CREATE TABLE tokens (hash TEXT PRIMARY KEY, role TEXT, created_at INTEGER, revoked INTEGER DEFAULT 0)',
    'CREATE TABLE pairing (kind TEXT PRIMARY KEY, secret_hash TEXT, expires_at INTEGER, errors INTEGER DEFAULT 0)',
    'CREATE TABLE participants (pid TEXT PRIMARY KEY, first_at INTEGER, last_at INTEGER)',
    'CREATE TABLE polls (id INTEGER PRIMARY KEY, slide INTEGER, opened_at INTEGER, closed_at INTEGER)',
    'CREATE TABLE votes (poll_id INTEGER, pid TEXT, choice TEXT, PRIMARY KEY (poll_id, pid))',
    'CREATE TABLE reactions (bucket INTEGER, slide INTEGER, kind TEXT, count INTEGER, PRIMARY KEY (bucket, slide, kind))',
    'CREATE TABLE clicks (link_id TEXT, pid TEXT, PRIMARY KEY (link_id, pid))',
    'CREATE TABLE presence (bucket INTEGER PRIMARY KEY, connected INTEGER)',
    'CREATE TABLE timers (kind TEXT PRIMARY KEY, due_at INTEGER)',
  ],
  // For the report: time on each slide, and the head count a window ended with.
  [
    'CREATE TABLE slide_time (n INTEGER PRIMARY KEY, first_at INTEGER, ms INTEGER, since INTEGER)',
    'ALTER TABLE presence ADD COLUMN last INTEGER',
  ],
  QUIZ_TABLES,
];

/** Set on a socket answer for a code that never existed, so the Worker can count the miss. */
export const MISS_HEADER = 'x-room-miss';

const ok = <T>(value: T): Result<T> => ({ ok: true, value });

function roleOf(request: Request): Role | null {
  const role = new URL(request.url).pathname.split('/')[3];
  return role === 'audience' || role === 'screen' || role === 'remote' ? role : null;
}

/** One live talk and its links page. Addressed by room code. */
export class RoomDO extends SqliteObject implements RoomRpc {
  /** Replaceable, so tests can fail the save or lower the ceiling. */
  sink: SummarySink;
  audienceLimit: number = LIMITS.audiencePerRoom;
  readonly #room: LiveRoom;
  /** Replaceable, so tests can lower the ceilings. */
  get limits(): RoomLimits {
    return this.#room.limits;
  }
  /** Replaceable, so tests can watch what is reported to the quota object. */
  get usage() {
    return this.#room.usage;
  }
  #delivering: Promise<void> | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env, MIGRATIONS);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    this.#room = new LiveRoom(
      ctx,
      env,
      (deckId, hash) => env.DECK.get(env.DECK.idFromName(deckId)).get(hash),
      imagesOverSocket(env),
    );
    this.sink = createSummarySink(env);
  }

  /** Experimental image push. Tests turn it on and replace its loader. */
  get images(): SlidePush {
    return this.#room.images;
  }

  // ------------------------------------------------------------ owner

  async create(input: RoomCreateInput): Promise<Result<null>> {
    if (this.#room.record()) return { ok: false, code: 'conflict' };
    const now = Date.now();
    this.ensureSchema();
    this.#room.create(input, now);
    await this.#room.timers.touch(now);
    return ok(null);
  }

  async liveStatus(roomId: string): Promise<Result<RoomLiveStatus>> {
    const owned = this.#owned(roomId);
    if (!owned.ok) return owned;
    const now = Date.now();
    const status = (kind: PairKind) =>
      deviceStatus(this.#room.store, kind, openSockets(this.ctx, kind).length > 0, now);
    return ok({
      status: owned.value.state.status,
      screen: status('screen'),
      remote: status('remote'),
    });
  }

  async startPairing(
    roomId: string,
    kind: PairKind,
  ): Promise<Result<{ secret: string; expiresAt: number }>> {
    const { secret, hash } = await newSecret(kind);
    const owned = this.#owned(roomId);
    if (!owned.ok) return owned;
    if (owned.value.state.status === 'ended') return { ok: false, code: 'conflict' };

    const now = Date.now();
    const expiresAt = now + LIMITS.pinTtlMs;
    this.#room.store.putPairing(kind, hash, expiresAt);
    await this.#room.timers.touch(now);
    return ok({ secret, expiresAt });
  }

  async revoke(roomId: string, kind: PairKind): Promise<Result<null>> {
    const owned = this.#owned(roomId);
    if (!owned.ok) return owned;
    this.#room.store.deletePairing(kind);
    this.#room.store.deleteTokens(kind);
    this.#disconnect(kind, CLOSE.unauthorized);
    return ok(null);
  }

  async end(roomId: string, ownerUid?: string): Promise<Result<RoomSummary>> {
    const owned = this.#owned(roomId);
    if (!owned.ok) return owned;
    if (ownerUid !== undefined && owned.value.ownerUid !== ownerUid) {
      return { ok: false, code: 'not_found' };
    }
    return ok(await this.#end());
  }

  async resetMetrics(roomId: string): Promise<Result<null>> {
    const owned = this.#owned(roomId);
    if (!owned.ok) return owned;
    if (owned.value.state.status === 'ended') return { ok: false, code: 'conflict' };
    const now = Date.now();
    this.#room.resetMetrics(now);
    await this.#room.timers.touch(now);
    return ok(null);
  }

  /** Reads the record itself: the summary is still owed after the links page has expired. */
  async outcome(roomId: string): Promise<Result<RoomOutcome | null>> {
    const record = this.#room.record();
    if (!record) return { ok: false, code: this.#room.store.isGone() ? 'gone' : 'not_found' };
    if (record.roomId !== roomId) return { ok: false, code: 'not_found' };
    const stored = this.#room.store.summary();
    const { status, endedAt, linksUntil } = record.state;
    if (status !== 'ended' || !stored || endedAt === null || linksUntil === null) return ok(null);
    const full = this.#room.store.report();
    return ok({ summary: stored.summary, ...(full && { full }), endedAt, linksUntil });
  }

  async destroy(roomId: string): Promise<Result<null>> {
    const record = this.#room.record();
    if (!record) {
      return this.#room.store.isGone() ? ok(null) : { ok: false, code: 'not_found' };
    }
    if (record.roomId !== roomId) return { ok: false, code: 'not_found' };
    await this.#room.erase();
    return ok(null);
  }

  // ------------------------------------------------------------ public

  async pair(kind: PairKind, secret: string): Promise<Result<{ token: string }>> {
    const token = randomSecret();
    const [secretHash, tokenHash] = await Promise.all([sha256Hex(secret), sha256Hex(token)]);
    const now = Date.now();
    const found = this.#room.lookup(now);
    if (!found.ok) return found;
    if (found.record.state.status === 'ended') return { ok: false, code: 'pin_expired' };

    const redeemed = redeem(this.#room.store, kind, secretHash, tokenHash, now);
    if (!redeemed.ok) return redeemed;
    // The pairing is complete: whoever held this role before is out.
    this.#disconnect(kind, CLOSE.replaced);
    // The screen keeps a copy of every slide as soon as it is paired.
    this.#spend(kind === 'screen' ? this.#room.deck().slides.length : 0);
    await this.#room.timers.touch(now);
    return ok({ token });
  }

  /**
   * An abuse report: who to record it against, or null when this room has been reported as
   * often as is worth keeping.
   */
  async flag(
    reason: FlagReason,
  ): Promise<Result<{ roomId: string; ownerUid: string; code: string } | null>> {
    const now = Date.now();
    const found = this.#room.lookup(now);
    if (!found.ok) return found;
    const { roomId, ownerUid, state } = found.record;
    this.#spend();
    if (!this.#room.store.takeFlag(reason, now)) return ok(null);
    return ok({ roomId, ownerUid, code: state.code });
  }

  async cardTitle(): Promise<string | null> {
    const found = this.#room.lookup(Date.now());
    if (!found.ok || found.record.state.status !== 'live') return null;
    this.#spend();
    return this.#room.deck().title;
  }

  async audienceState(
    pid: string | null,
    since: number | null,
  ): Promise<Result<AudienceSnapshot | null>> {
    const now = Date.now();
    const found = this.#room.lookup(now);
    if (!found.ok) return found;
    const { record } = found;
    this.#spend();
    if (pid && record.state.status === 'live') {
      const joined = await this.#joinOverHttp(pid, now);
      if (!joined.ok) return joined;
    }
    const seq = record.seq.audience;
    if (since === seq) return ok(null);
    const state = viewFor('audience', record.sent.audience ?? record.state, this.#room.deck());
    return ok({ seq, now, state });
  }

  async audienceVote(pid: string, choice: VoteChoice): Promise<Result<null>> {
    // A 204 would tell the phone its choice stands, so a refused one must say otherwise.
    return this.#overHttp(pid, (now) =>
      this.#room.vote(pid, choice, now)?.refused ? 'rate_limited' : null,
    );
  }

  async audienceReact(pid: string, kind: ReactionKind, count: number): Promise<Result<null>> {
    return this.#overHttp(pid, (now) => {
      if (this.#room.counts(pid, now)) this.#room.reactOverHttp(pid, kind, count, now);
      return null;
    });
  }

  async audienceClick(pid: string, linkId: string): Promise<Result<null>> {
    return this.#overHttp(pid, (now) => {
      if (this.#room.counts(pid, now)) this.#room.click(pid, linkId);
      return null;
    });
  }

  // ------------------------------------------------------------ WebSocket

  /** Upgrade requests forwarded by the Worker, which has already checked `Origin` and code. */
  override async fetch(request: Request): Promise<Response> {
    const role = roleOf(request);
    if (!role) return new Response(null, { status: 404 });
    const token = role === 'audience' ? null : readCookie(request, cookieName(role));
    const tokenHash = token ? await sha256Hex(token) : null;

    const now = Date.now();
    const found = this.#room.lookup(now);
    if (!found.ok) {
      const miss = found.code === 'not_found' ? { [MISS_HEADER]: '1' } : undefined;
      return rejectSocket(CLOSE.notFound, miss);
    }
    if (found.record.state.status === 'ended') return rejectSocket(CLOSE.ended);
    if (role !== 'audience' && !(tokenHash && holdsToken(this.#room.store, role, tokenHash))) {
      return rejectSocket(CLOSE.unauthorized);
    }
    if (role === 'audience' && this.#audienceFull(now)) return rejectSocket(CLOSE.full);

    this.#spend();
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [role]);
    server.serializeAttachment(newAttachment(role, now));
    this.#room.outbox.snapshot(server, found.record, role);
    if (role === 'audience' && this.images.enabled) this.ctx.waitUntil(this.images.greet(server));
    if (role === 'screen') this.#room.outbox.metricsChanged();
    if (role === 'remote') {
      this.#room.outbox.greetRemote(server, now);
      this.#room.watchReactionDecay();
    }
    // A phone asks with `hello`; the screen and the remote are told as they connect.
    if (role !== 'audience') this.#room.quiz.greet(server, role, null, now);
    await this.#room.timers.touch(now);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    // A socket the room has already closed may still have frames on the way.
    if (ws.readyState !== WebSocket.READY_STATE_OPEN) return;
    await handleMessage(this.#room, ws, message, () => this.#end());
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    this.#left(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.#left(ws);
  }

  // ------------------------------------------------------------ deadlines

  override async alarm(): Promise<void> {
    if (!this.#room.record()) return;
    for (const kind of this.#room.store.dueTimers(Date.now())) {
      if (kind === 'links') {
        await this.#expireLinks();
      } else if (kind === 'idle') {
        await this.#end(true);
        // A deadline left in the past would fire the alarm again and again.
        await this.#room.timers.clear('idle');
      } else if (kind === 'quiz') {
        await this.#room.quiz.alarm(Date.now());
      } else {
        await this.#deliverSummary();
      }
      // The links page may be gone, and its tables with it.
      if (!this.#room.record()) return;
    }
    await this.#room.timers.arm();
  }

  // ------------------------------------------------------------ helpers

  /** A call that came through the Worker, plus the images it leads to. */
  #spend(images = 0): void {
    this.#room.usage.worker(1 + images);
    this.#room.usage.request();
  }

  /**
   * True when there is no place left for one more phone. Only then are the sockets that never
   * said who they are sent away, so that they do not hold places of people who would.
   */
  #audienceFull(now: number): boolean {
    const sockets = openSockets(this.ctx, 'audience');
    if (sockets.length < this.audienceLimit) return false;
    let taken = 0;
    for (const ws of sockets) {
      const { pid, connectedAt } = attachmentOf(ws);
      if (!pid && now - connectedAt >= ROOM_CEILINGS.helloTimeoutMs) close(ws, CLOSE.excess);
      else taken += 1;
    }
    return taken >= this.audienceLimit;
  }

  #owned(roomId: string): Result<RoomRecord> {
    const found = this.#room.lookup(Date.now());
    if (!found.ok) return found;
    return found.record.roomId === roomId ? ok(found.record) : { ok: false, code: 'not_found' };
  }

  async #end(forgotten = false): Promise<RoomSummary> {
    const now = Date.now();
    const wasLive = this.#room.record()?.state.status === 'live';
    const summary = await this.#room.end(now, forgotten);
    if (wasLive) {
      // The retry is scheduled before the first attempt, so a restart cannot lose the summary.
      await this.#room.timers.set('summary', now + retryDelay(1));
      this.ctx.waitUntil(this.#deliverSummary());
    }
    return summary;
  }

  /** A summary still unsaved keeps the room for up to another 7 days. */
  async #expireLinks(): Promise<void> {
    if (this.#room.store.summary()?.saved === false) await this.#deliverSummary();
    const record = this.#room.record();
    if (!record) return;
    const giveUpAt = (record.state.linksUntil ?? 0) + LIMITS.linksPageMs;
    if (this.#room.store.summary()?.saved === false && Date.now() < giveUpAt) {
      await this.#room.timers.set('links', giveUpAt);
    } else {
      await this.#room.erase();
    }
  }

  #deliverSummary(): Promise<void> {
    this.#delivering ??= this.#trySummary().finally(() => {
      this.#delivering = null;
    });
    return this.#delivering;
  }

  async #trySummary(): Promise<void> {
    const record = this.#room.record();
    const pending = record && this.#room.store.summary();
    if (!record) return;
    if (!pending || pending.saved) return this.#room.timers.clear('summary');

    let saved = true;
    const full = this.#room.store.report();
    try {
      await this.sink.save({
        roomId: record.roomId,
        ownerUid: record.ownerUid,
        code: record.state.code,
        summary: pending.summary,
        ...(full && { full }),
        endedAt: record.state.endedAt ?? Date.now(),
        linksUntil: record.state.linksUntil ?? Date.now(),
      });
    } catch {
      saved = false;
    }
    // The room may have been erased while the save was in flight.
    if (this.#room.record()?.roomId !== record.roomId) return;

    if (saved) {
      this.#room.store.saveSummary({ ...pending, saved });
      await this.#room.timers.clear('summary');
      // Only the summary was holding an expired room.
      const { linksUntil } = record.state;
      if (linksUntil !== null && Date.now() >= linksUntil) await this.#room.erase();
    } else {
      const failures = pending.failures + 1;
      this.#room.store.saveSummary({ ...pending, failures });
      await this.#room.timers.set('summary', Date.now() + retryDelay(failures));
    }
  }

  #disconnect(kind: PairKind, code: CloseCode): void {
    for (const ws of openSockets(this.ctx, kind)) close(ws, code);
    this.#room.outbox.metricsChanged();
  }

  async #joinOverHttp(pid: string, now: number): Promise<Result<null>> {
    if (!this.#room.activity.admit(pid, now)) return { ok: false, code: 'rate_limited' };
    this.#room.see(pid, now);
    this.#room.presenceChanged(now);
    await this.#room.timers.touch(now);
    return ok(null);
  }

  /** An action of the HTTP fallback. After the talk ends it is accepted and ignored. */
  async #overHttp(pid: string, act: (now: number) => ErrorCode | null): Promise<Result<null>> {
    const now = Date.now();
    const found = this.#room.lookup(now);
    if (!found.ok) return found;
    this.#spend();
    if (found.record.state.status === 'ended') return ok(null);
    const joined = await this.#joinOverHttp(pid, now);
    if (!joined.ok) return joined;
    const refused = act(now);
    return refused ? { ok: false, code: refused } : joined;
  }

  #left(ws: WebSocket): void {
    const now = Date.now();
    const found = this.#room.lookup(now);
    if (!found.ok || found.record.state.status === 'ended') return;
    if (attachmentOf(ws).role === 'audience') this.#room.presenceChanged(now, ws);
    else this.#room.outbox.metricsChanged();
  }
}
