/* All the SQL of the quiz. Every method is synchronous, so a sequence of them is atomic. */
import type { QuizState } from '@slidezap/protocol';

/** Schema of the room, version 3. `IF NOT EXISTS` lets an upgrade be applied again. */
export const QUIZ_TABLES: readonly string[] = [
  'CREATE TABLE IF NOT EXISTS quiz_state (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT)',
  // WITHOUT ROWID: a row and its key are one, so each write costs as few rows as it can.
  'CREATE TABLE IF NOT EXISTS quiz_players (pid TEXT PRIMARY KEY, nick TEXT, nick_key TEXT UNIQUE, score INTEGER DEFAULT 0) WITHOUT ROWID',
  'CREATE TABLE IF NOT EXISTS quiz_answers (round_id TEXT, pid TEXT, choice INTEGER, at INTEGER, ms INTEGER, points INTEGER, PRIMARY KEY (round_id, pid)) WITHOUT ROWID',
];

export interface QuizPlayer {
  pid: string;
  nick: string;
  score: number;
  /** Equal scores share the place, and the next one is skipped. */
  place: number;
}

export interface QuizAnswerRow {
  choice: number;
  points: number;
}

export interface QuizAnswerInput extends QuizAnswerRow {
  round: string;
  pid: string;
  at: number;
  /** Time taken to answer, pauses left out. */
  ms: number;
}

export interface QuizTiming {
  round: string;
  choice: number;
  ms: number;
}

export class QuizStore {
  readonly #sql: SqlStorage;
  readonly #wrote: (rows: number) => void;

  constructor(sql: SqlStorage, wrote: (rows: number) => void) {
    this.#sql = sql;
    this.#wrote = wrote;
  }

  #write(query: string, ...bindings: SqlStorageValue[]): number {
    const rows = this.#sql.exec(query, ...bindings).rowsWritten;
    if (rows > 0) this.#wrote(rows);
    return rows;
  }

  state(): QuizState | null {
    const row = this.#sql
      .exec<{ json: string }>('SELECT json FROM quiz_state WHERE id = 1')
      .toArray()[0];
    return row ? (JSON.parse(row.json) as QuizState) : null;
  }

  saveState(state: QuizState): void {
    this.#write(
      'INSERT OR REPLACE INTO quiz_state (id, json) VALUES (1, ?)',
      JSON.stringify(state),
    );
  }

  /** Forgets players, answers and where the quiz stood. */
  clear(): void {
    for (const table of ['quiz_state', 'quiz_players', 'quiz_answers']) {
      this.#write(`DELETE FROM ${table}`);
    }
  }

  hasPlayer(pid: string): boolean {
    return this.#sql.exec('SELECT 1 FROM quiz_players WHERE pid = ?', pid).toArray().length > 0;
  }

  nickTaken(key: string): boolean {
    return (
      this.#sql.exec('SELECT 1 FROM quiz_players WHERE nick_key = ?', key).toArray().length > 0
    );
  }

  addPlayer(pid: string, nick: string, key: string): void {
    this.#write(
      'INSERT INTO quiz_players (pid, nick, nick_key, score) VALUES (?, ?, ?, 0)',
      pid,
      nick,
      key,
    );
  }

  playerCount(): number {
    return this.#sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM quiz_players').one().n;
  }

  /** Everyone with their place, from the top, in one query. */
  ranking(): QuizPlayer[] {
    return this.#sql
      .exec<{ pid: string; nick: string; score: number; place: number }>(
        'SELECT pid, nick, score, RANK() OVER (ORDER BY score DESC) AS place FROM quiz_players ORDER BY score DESC, nick',
      )
      .toArray();
  }

  player(pid: string): QuizPlayer | null {
    const row = this.#sql
      .exec<{ pid: string; nick: string; score: number; place: number }>(
        'SELECT pid, nick, score, (SELECT COUNT(*) FROM quiz_players o WHERE o.score > p.score) + 1 AS place FROM quiz_players p WHERE pid = ?',
        pid,
      )
      .toArray()[0];
    return row ?? null;
  }

  /** False when this player had already answered the round: the first answer stays. */
  addAnswer({ round, pid, choice, at, ms, points }: QuizAnswerInput): boolean {
    return (
      this.#write(
        'INSERT OR IGNORE INTO quiz_answers (round_id, pid, choice, at, ms, points) VALUES (?, ?, ?, ?, ?, ?)',
        round,
        pid,
        choice,
        at,
        ms,
        points,
      ) > 0
    );
  }

  answer(round: string, pid: string): QuizAnswerRow | null {
    const row = this.#sql
      .exec<{ choice: number; points: number }>(
        'SELECT choice, points FROM quiz_answers WHERE round_id = ? AND pid = ?',
        round,
        pid,
      )
      .toArray()[0];
    return row ?? null;
  }

  answers(round: string): Map<string, QuizAnswerRow> {
    const rows = this.#sql.exec<{ pid: string; choice: number; points: number }>(
      'SELECT pid, choice, points FROM quiz_answers WHERE round_id = ?',
      round,
    );
    return new Map(rows.toArray().map(({ pid, choice, points }) => [pid, { choice, points }]));
  }

  answerCount(round: string): number {
    return this.#sql
      .exec<{ n: number }>('SELECT COUNT(*) AS n FROM quiz_answers WHERE round_id = ?', round)
      .one().n;
  }

  /** Every answer without whose it is, for the report. */
  timings(): QuizTiming[] {
    return this.#sql
      .exec<{
        round: string;
        choice: number;
        ms: number;
      }>('SELECT round_id AS round, choice, ms FROM quiz_answers')
      .toArray();
  }

  /** Adds the points of a round to the scores. Call once per round. */
  score(round: string): void {
    this.#write(
      'UPDATE quiz_players SET score = score + a.points FROM quiz_answers AS a WHERE a.round_id = ? AND a.pid = quiz_players.pid AND a.points > 0',
      round,
    );
  }

  discard(round: string): void {
    this.#write('DELETE FROM quiz_answers WHERE round_id = ?', round);
  }
}
