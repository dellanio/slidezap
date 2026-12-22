import {
  LIMITS,
  ROOM_CEILINGS,
  type FlagReason,
  type PairKind,
  type ReactionKind,
  type Role,
  type RoomDeck,
  type RoomReport,
  type RoomState,
  type RoomSummary,
  type VoteChoice,
} from '@slidezap/protocol';
import type { Usage } from '../quota/QuotaDO.js';
import { schemaVersion } from '../lib/migrate.js';

/** The one row of the `room` table. */
export interface RoomRecord {
  roomId: string;
  ownerUid: string;
  state: RoomState;
  /** The state a role was last sent, kept only while it lags behind `state`. */
  sent: Partial<Record<Role, RoomState>>;
  /** One counter per role: a change a role cannot see must not leave a gap in its sequence. */
  seq: Record<Role, number>;
  /** Changes of mind written in the current poll. */
  voteChanges?: number;
}

export interface SummaryRecord {
  summary: RoomSummary;
  failures: number;
  saved: boolean;
}

export type TimerKind = 'idle' | 'links' | 'summary' | 'quiz';

export interface StoredUsage {
  /** Spent and not reported yet. */
  pending: Usage;
  reportedAt: number;
}

export interface PairingRow {
  secretHash: string;
  expiresAt: number;
  errors: number;
}

export interface ReactionEntry {
  bucket: number;
  slide: number;
  kind: ReactionKind;
  count: number;
}

export interface SlideTime {
  n: number;
  firstAt: number;
  ms: number;
}

export interface PresenceWindow {
  bucket: number;
  /** Highest count seen in the window. */
  connected: number;
  /** Count when the window was last written: what the quiet windows after it still have. */
  last: number;
}

export interface PollResult {
  slide: number;
  up: number;
  down: number;
}

/** Key of the mark left behind by an erased room. */
const GONE = 'gone';
const SUMMARY = 'summary';
const REPORT = 'report';
const USAGE = 'usage';
const FLAGS = 'flags';
const FLAG_WINDOW_MS = 24 * 60 * 60 * 1000;

interface FlagLog {
  total: number;
  windows: Partial<Record<FlagReason, { since: number; count: number }>>;
}

/** All the SQL of a room. Every method is synchronous, so a sequence of them is atomic. */
export class RoomStore {
  readonly #storage: DurableObjectStorage;
  /** Rows written since the last `takeRows()`, for the quota estimate. */
  #rows = 0;

  constructor(storage: DurableObjectStorage) {
    this.#storage = storage;
  }

  get #sql(): SqlStorage {
    return this.#storage.sql;
  }

  /** A statement that writes. */
  #write(query: string, ...bindings: SqlStorageValue[]): void {
    this.#rows += this.#sql.exec(query, ...bindings).rowsWritten;
  }

  takeRows(): number {
    const rows = this.#rows;
    this.#rows = 0;
    return rows;
  }

  /** For writes made elsewhere, such as the alarm and the quiz. */
  countRow(rows = 1): void {
    this.#rows += rows;
  }

  /** False for a code never used or erased. Asking writes nothing. */
  hasSchema(): boolean {
    return schemaVersion(this.#sql) > 0;
  }

  // ------------------------------------------------------------ room and deck

  record(): RoomRecord | null {
    return this.#json<RoomRecord>('SELECT json FROM room WHERE id = 1');
  }

  saveRecord(record: RoomRecord): void {
    this.#write(
      'INSERT OR REPLACE INTO room (id, json, seq) VALUES (1, ?, ?)',
      JSON.stringify(record),
      record.seq.audience,
    );
  }

  deck(): RoomDeck | null {
    return this.#json<RoomDeck>('SELECT json FROM deck WHERE id = 1');
  }

  saveDeck(deck: RoomDeck): void {
    this.#write('INSERT OR REPLACE INTO deck (id, json) VALUES (1, ?)', JSON.stringify(deck));
  }

  #json<T>(query: string): T | null {
    const row = this.#sql.exec<{ json: string }>(query).toArray()[0];
    return row ? (JSON.parse(row.json) as T) : null;
  }

  isGone(): boolean {
    return this.#storage.kv.get<boolean>(GONE) === true;
  }

  clearGone(): void {
    this.#storage.kv.delete(GONE);
  }

  /** Drops every table and the alarm, then leaves the mark that answers `gone`. */
  async erase(): Promise<void> {
    await this.#storage.deleteAlarm();
    await this.#storage.deleteAll();
    this.#storage.kv.put(GONE, true);
  }

  // ------------------------------------------------------------ credentials

  putPairing(kind: PairKind, secretHash: string, expiresAt: number): void {
    this.#write(
      'INSERT OR REPLACE INTO pairing (kind, secret_hash, expires_at, errors) VALUES (?, ?, ?, 0)',
      kind,
      secretHash,
      expiresAt,
    );
  }

  pairing(kind: PairKind): PairingRow | null {
    const row = this.#sql
      .exec<{ secret_hash: string; expires_at: number; errors: number }>(
        'SELECT secret_hash, expires_at, errors FROM pairing WHERE kind = ?',
        kind,
      )
      .toArray()[0];
    return row
      ? { secretHash: row.secret_hash, expiresAt: row.expires_at, errors: row.errors }
      : null;
  }

  addPairingError(kind: PairKind): void {
    this.#write('UPDATE pairing SET errors = errors + 1 WHERE kind = ?', kind);
  }

  deletePairing(kind: PairKind): void {
    this.#write('DELETE FROM pairing WHERE kind = ?', kind);
  }

  /** One token per role: the new one replaces whatever was there. */
  replaceToken(kind: PairKind, hash: string, now: number): void {
    this.deleteTokens(kind);
    this.#write(
      'INSERT INTO tokens (hash, role, created_at, revoked) VALUES (?, ?, ?, 0)',
      hash,
      kind,
      now,
    );
  }

  tokenHashes(kind: PairKind): string[] {
    return this.#sql
      .exec<{ hash: string }>('SELECT hash FROM tokens WHERE role = ? AND revoked = 0', kind)
      .toArray()
      .map((row) => row.hash);
  }

  deleteTokens(kind: PairKind): void {
    this.#write('DELETE FROM tokens WHERE role = ?', kind);
  }

  clearCredentials(): void {
    this.#write('DELETE FROM tokens');
    this.#write('DELETE FROM pairing');
  }

  // ------------------------------------------------------------ audience

  /** Writes a new device, and then its last visit at most once a minute. */
  seeParticipant(pid: string, now: number): void {
    this.#write(
      `INSERT INTO participants (pid, first_at, last_at) VALUES (?, ?, ?)
       ON CONFLICT (pid) DO UPDATE SET last_at = excluded.last_at
       WHERE excluded.last_at - participants.last_at >= 60000`,
      pid,
      now,
      now,
    );
  }

  participants(): { pid: string; firstAt: number }[] {
    return this.#sql
      .exec<{ pid: string; firstAt: number }>(
        'SELECT pid, first_at AS firstAt FROM participants ORDER BY first_at',
      )
      .toArray();
  }

  participantCount(): number {
    return this.#count('SELECT COUNT(*) AS n FROM participants');
  }

  openPoll(id: number, slide: number, now: number): void {
    this.#write(
      'INSERT OR REPLACE INTO polls (id, slide, opened_at, closed_at) VALUES (?, ?, ?, NULL)',
      id,
      slide,
      now,
    );
  }

  closePoll(id: number, now: number): void {
    this.#write('UPDATE polls SET closed_at = ? WHERE id = ?', now, id);
  }

  vote(pollId: number, pid: string): VoteChoice | null {
    const row = this.#sql
      .exec<{ choice: VoteChoice }>(
        'SELECT choice FROM votes WHERE poll_id = ? AND pid = ?',
        pollId,
        pid,
      )
      .toArray()[0];
    return row?.choice ?? null;
  }

  putVote(pollId: number, pid: string, choice: VoteChoice): void {
    this.#write(
      'INSERT OR REPLACE INTO votes (poll_id, pid, choice) VALUES (?, ?, ?)',
      pollId,
      pid,
      choice,
    );
  }

  voteCounts(pollId: number): { up: number; down: number } {
    const counts = { up: 0, down: 0 };
    const rows = this.#sql.exec<{ choice: VoteChoice; n: number }>(
      'SELECT choice, COUNT(*) AS n FROM votes WHERE poll_id = ? GROUP BY choice',
      pollId,
    );
    for (const row of rows) counts[row.choice] = row.n;
    return counts;
  }

  pollResults(): PollResult[] {
    return this.#sql
      .exec<{ slide: number; up: number; down: number }>(
        `SELECT p.slide AS slide,
                COUNT(CASE WHEN v.choice = 'up' THEN 1 END) AS up,
                COUNT(CASE WHEN v.choice = 'down' THEN 1 END) AS down
         FROM polls p LEFT JOIN votes v ON v.poll_id = p.id
         GROUP BY p.id ORDER BY p.id`,
      )
      .toArray();
  }

  addReactions(entries: readonly ReactionEntry[]): void {
    for (const { bucket, slide, kind, count } of entries) {
      this.#write(
        'INSERT INTO reactions (bucket, slide, kind, count) VALUES (?, ?, ?, ?) ON CONFLICT (bucket, slide, kind) DO UPDATE SET count = count + excluded.count',
        bucket,
        slide,
        kind,
        count,
      );
    }
  }

  reactionTotals(): { kind: ReactionKind; count: number }[] {
    return this.#sql
      .exec<{ kind: ReactionKind; count: number }>(
        'SELECT kind, SUM(count) AS count FROM reactions GROUP BY kind',
      )
      .toArray();
  }

  reactionsBySlide(): { slide: number; count: number }[] {
    return this.#sql
      .exec<{ slide: number; count: number }>(
        'SELECT slide, SUM(count) AS count FROM reactions GROUP BY slide',
      )
      .toArray();
  }

  reactionsByWindow(): { bucket: number; count: number }[] {
    return this.#sql
      .exec<{ bucket: number; count: number }>(
        'SELECT bucket, SUM(count) AS count FROM reactions GROUP BY bucket',
      )
      .toArray();
  }

  addClick(linkId: string, pid: string): void {
    this.#write('INSERT OR IGNORE INTO clicks (link_id, pid) VALUES (?, ?)', linkId, pid);
  }

  clickerCount(): number {
    return this.#count('SELECT COUNT(DISTINCT pid) AS n FROM clicks');
  }

  clicksByLink(): { linkId: string; clicks: number }[] {
    return this.#sql
      .exec<{ linkId: string; clicks: number }>(
        'SELECT link_id AS linkId, COUNT(*) AS clicks FROM clicks GROUP BY link_id ORDER BY clicks DESC, link_id',
      )
      .toArray();
  }

  /** Keeps the highest count of each window, and the latest one. */
  putPresence(bucket: number, connected: number, last: number): void {
    this.#write(
      'INSERT INTO presence (bucket, connected, last) VALUES (?, ?, ?) ON CONFLICT (bucket) DO UPDATE SET connected = MAX(connected, excluded.connected), last = excluded.last',
      bucket,
      connected,
      last,
    );
  }

  presenceWindows(): PresenceWindow[] {
    return this.#sql
      .exec<{ bucket: number; connected: number; last: number }>(
        'SELECT bucket, connected, COALESCE(last, connected) AS last FROM presence ORDER BY bucket',
      )
      .toArray();
  }

  peakPresence(): number {
    return this.#count('SELECT COALESCE(MAX(connected), 0) AS n FROM presence');
  }

  #count(query: string): number {
    return this.#sql.exec<{ n: number }>(query).one().n;
  }

  // ------------------------------------------------------------ time on each slide

  /** Stops the clock of the slide on screen. */
  closeSlides(now: number): void {
    this.#write(
      'UPDATE slide_time SET ms = ms + MAX(0, ? - since), since = NULL WHERE since IS NOT NULL',
      now,
    );
  }

  /** Starts the clock of a slide, stopping any other. Coming back to a slide adds to it. */
  enterSlide(n: number, now: number): void {
    this.closeSlides(now);
    this.#write(
      'INSERT INTO slide_time (n, first_at, ms, since) VALUES (?, ?, 0, ?) ON CONFLICT (n) DO UPDATE SET since = excluded.since',
      n,
      now,
      now,
    );
  }

  slideTimes(): SlideTime[] {
    return this.#sql
      .exec<{
        n: number;
        firstAt: number;
        ms: number;
      }>('SELECT n, first_at AS firstAt, ms FROM slide_time ORDER BY n')
      .toArray();
  }

  /** The last moment anything was recorded, or null for a room where nothing was. */
  lastActivity(): number | null {
    const window = LIMITS.reportWindowMs;
    // One query each: the runtime accepts only a few terms in a compound SELECT.
    const latest = [
      'SELECT MAX(since) AS at FROM slide_time',
      'SELECT MAX(last_at) AS at FROM participants',
      'SELECT MAX(MAX(opened_at), COALESCE(MAX(closed_at), 0)) AS at FROM polls',
      `SELECT MAX(bucket) * ${window} AS at FROM presence`,
      `SELECT MAX(bucket) * ${window} AS at FROM reactions`,
    ].flatMap((query) => this.#sql.exec<{ at: number | null }>(query).one().at ?? []);
    return latest.length ? Math.max(...latest) : null;
  }

  /** Forgets everything the summary and the report are made of. */
  clearMetrics(): void {
    this.#write('DELETE FROM participants');
    this.#write('DELETE FROM polls');
    this.#write('DELETE FROM votes');
    this.#write('DELETE FROM reactions');
    this.#write('DELETE FROM clicks');
    this.#write('DELETE FROM presence');
    this.#write('DELETE FROM slide_time');
  }

  // ------------------------------------------------------------ timers and summary

  timer(kind: TimerKind): number | null {
    const row = this.#sql
      .exec<{ due_at: number }>('SELECT due_at FROM timers WHERE kind = ?', kind)
      .toArray()[0];
    return row?.due_at ?? null;
  }

  setTimer(kind: TimerKind, dueAt: number): void {
    this.#write('INSERT OR REPLACE INTO timers (kind, due_at) VALUES (?, ?)', kind, dueAt);
  }

  deleteTimer(kind: TimerKind): void {
    this.#write('DELETE FROM timers WHERE kind = ?', kind);
  }

  dueTimers(now: number): TimerKind[] {
    return this.#sql
      .exec<{ kind: TimerKind }>('SELECT kind FROM timers WHERE due_at <= ? ORDER BY due_at', now)
      .toArray()
      .map((row) => row.kind);
  }

  nextDue(): number | null {
    return this.#sql.exec<{ due: number | null }>('SELECT MIN(due_at) AS due FROM timers').one()
      .due;
  }

  summary(): SummaryRecord | null {
    return this.#storage.kv.get<SummaryRecord>(SUMMARY) ?? null;
  }

  saveSummary(record: SummaryRecord): void {
    this.#storage.kv.put(SUMMARY, record);
    this.countRow();
  }

  /** Written once, when the talk ends, apart from the summary that each retry rewrites. */
  report(): RoomReport | null {
    return this.#storage.kv.get<RoomReport>(REPORT) ?? null;
  }

  saveReport(report: RoomReport): void {
    this.#storage.kv.put(REPORT, report);
    this.countRow();
  }

  // ------------------------------------------------------------ usage and reports

  usage(): StoredUsage | null {
    return this.#storage.kv.get<StoredUsage>(USAGE) ?? null;
  }

  /** Not counted here: the meter includes this row in what it saves. */
  saveUsage(usage: StoredUsage): void {
    this.#storage.kv.put(USAGE, usage);
  }

  /**
   * False when this room has been reported as often as is worth recording: per reason in 24
   * hours, so that one kind of report cannot crowd out the others, and in all.
   */
  takeFlag(reason: FlagReason, now: number): boolean {
    const log = this.#storage.kv.get<FlagLog>(FLAGS) ?? { total: 0, windows: {} };
    const last = log.windows[reason];
    const window = last && now - last.since < FLAG_WINDOW_MS ? last : { since: now, count: 0 };
    if (
      log.total >= ROOM_CEILINGS.flagsPerRoom ||
      window.count >= ROOM_CEILINGS.flagsPerReasonPerDay
    ) {
      return false;
    }
    this.#storage.kv.put<FlagLog>(FLAGS, {
      total: log.total + 1,
      windows: { ...log.windows, [reason]: { ...window, count: window.count + 1 } },
    });
    this.countRow();
    return true;
  }
}
