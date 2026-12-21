import type {
  PairKind,
  ReactionKind,
  Role,
  RoomDeck,
  RoomState,
  RoomSummary,
  VoteChoice,
} from '@slidezap/protocol';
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
}

export interface SummaryRecord {
  summary: RoomSummary;
  failures: number;
  saved: boolean;
}

export type TimerKind = 'idle' | 'links' | 'summary';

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

export interface PollResult {
  slide: number;
  up: number;
  down: number;
}

/** Key of the mark left behind by an erased room. */
const GONE = 'gone';
const SUMMARY = 'summary';

/** All the SQL of a room. Every method is synchronous, so a sequence of them is atomic. */
export class RoomStore {
  readonly #storage: DurableObjectStorage;

  constructor(storage: DurableObjectStorage) {
    this.#storage = storage;
  }

  get #sql(): SqlStorage {
    return this.#storage.sql;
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
    this.#sql.exec(
      'INSERT OR REPLACE INTO room (id, json, seq) VALUES (1, ?, ?)',
      JSON.stringify(record),
      record.seq.audience,
    );
  }

  deck(): RoomDeck | null {
    return this.#json<RoomDeck>('SELECT json FROM deck WHERE id = 1');
  }

  saveDeck(deck: RoomDeck): void {
    this.#sql.exec('INSERT OR REPLACE INTO deck (id, json) VALUES (1, ?)', JSON.stringify(deck));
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
    this.#sql.exec(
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
    this.#sql.exec('UPDATE pairing SET errors = errors + 1 WHERE kind = ?', kind);
  }

  deletePairing(kind: PairKind): void {
    this.#sql.exec('DELETE FROM pairing WHERE kind = ?', kind);
  }

  /** One token per role: the new one replaces whatever was there. */
  replaceToken(kind: PairKind, hash: string, now: number): void {
    this.deleteTokens(kind);
    this.#sql.exec(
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
    this.#sql.exec('DELETE FROM tokens WHERE role = ?', kind);
  }

  clearCredentials(): void {
    this.#sql.exec('DELETE FROM tokens');
    this.#sql.exec('DELETE FROM pairing');
  }

  // ------------------------------------------------------------ audience

  seeParticipant(pid: string, now: number): void {
    this.#sql.exec(
      `INSERT INTO participants (pid, first_at, last_at) VALUES (?, ?, ?)
       ON CONFLICT (pid) DO UPDATE SET last_at = excluded.last_at
       WHERE excluded.last_at - participants.last_at >= 60000`,
      pid,
      now,
      now,
    );
  }

  participantCount(): number {
    return this.#count('SELECT COUNT(*) AS n FROM participants');
  }

  openPoll(id: number, slide: number, now: number): void {
    this.#sql.exec(
      'INSERT OR REPLACE INTO polls (id, slide, opened_at, closed_at) VALUES (?, ?, ?, NULL)',
      id,
      slide,
      now,
    );
  }

  closePoll(id: number, now: number): void {
    this.#sql.exec('UPDATE polls SET closed_at = ? WHERE id = ?', now, id);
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
    this.#sql.exec(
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
      this.#sql.exec(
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

  addClick(linkId: string, pid: string): void {
    this.#sql.exec('INSERT OR IGNORE INTO clicks (link_id, pid) VALUES (?, ?)', linkId, pid);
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

  /** Keeps the highest count of each window. */
  putPresence(bucket: number, connected: number): void {
    this.#sql.exec(
      'INSERT INTO presence (bucket, connected) VALUES (?, ?) ON CONFLICT (bucket) DO UPDATE SET connected = MAX(connected, excluded.connected)',
      bucket,
      connected,
    );
  }

  peakPresence(): number {
    return this.#count('SELECT COALESCE(MAX(connected), 0) AS n FROM presence');
  }

  #count(query: string): number {
    return this.#sql.exec<{ n: number }>(query).one().n;
  }

  // ------------------------------------------------------------ timers and summary

  timer(kind: TimerKind): number | null {
    const row = this.#sql
      .exec<{ due_at: number }>('SELECT due_at FROM timers WHERE kind = ?', kind)
      .toArray()[0];
    return row?.due_at ?? null;
  }

  setTimer(kind: TimerKind, dueAt: number): void {
    this.#sql.exec('INSERT OR REPLACE INTO timers (kind, due_at) VALUES (?, ?)', kind, dueAt);
  }

  deleteTimer(kind: TimerKind): void {
    this.#sql.exec('DELETE FROM timers WHERE kind = ?', kind);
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
  }
}
