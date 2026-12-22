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

interface Player {
  pid: string;
  nick: string;
  key: string;
  score: number;
}

/**
 * The tables are the truth. Players and answers are mirrored in memory, read once after each
 * restart, so that phones asking where the quiz stands, however often, read no rows.
 */
export class QuizStore {
  readonly #sql: SqlStorage;
  readonly #wrote: (rows: number) => void;
  #players: Map<string, Player> | null = null;
  /** By place, from the top. Null when a player or a score changed. */
  #ranked: Map<string, QuizPlayer> | null = null;
  readonly #answers = new Map<string, Map<string, QuizAnswerRow>>();
  /** Whoever has answered at least once. */
  #answered: Set<string> | null = null;

  constructor(sql: SqlStorage, wrote: (rows: number) => void) {
    this.#sql = sql;
    this.#wrote = wrote;
  }

  /** Drops what is held in memory. */
  forget(): void {
    this.#players = null;
    this.#ranked = null;
    this.#answers.clear();
    this.#answered = null;
  }

  #write(query: string, ...bindings: SqlStorageValue[]): number {
    const rows = this.#sql.exec(query, ...bindings).rowsWritten;
    if (rows > 0) this.#wrote(rows);
    return rows;
  }

  #load(): Map<string, Player> {
    this.#players ??= new Map(
      this.#sql
        .exec<{ pid: string; nick: string; key: string; score: number }>(
          'SELECT pid, nick, nick_key AS key, score FROM quiz_players',
        )
        .toArray()
        .map((player) => [player.pid, player]),
    );
    return this.#players;
  }

  #places(): Map<string, QuizPlayer> {
    if (this.#ranked) return this.#ranked;
    const sorted = [...this.#load().values()].sort(
      (a, b) => b.score - a.score || (a.nick < b.nick ? -1 : 1),
    );
    let place = 0;
    this.#ranked = new Map(
      sorted.map(({ pid, nick, score }, i) => {
        if (i === 0 || score !== sorted[i - 1]?.score) place = i + 1;
        return [pid, { pid, nick, score, place }];
      }),
    );
    return this.#ranked;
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
    this.#write('DELETE FROM quiz_state');
    this.#write('DELETE FROM quiz_players');
    this.#write('DELETE FROM quiz_answers');
    this.forget();
  }

  hasPlayer(pid: string): boolean {
    return this.#load().has(pid);
  }

  nickTaken(key: string): boolean {
    for (const player of this.#load().values()) if (player.key === key) return true;
    return false;
  }

  addPlayer(pid: string, nick: string, key: string): void {
    const players = this.#load();
    this.#write(
      'INSERT INTO quiz_players (pid, nick, nick_key, score) VALUES (?, ?, ?, 0)',
      pid,
      nick,
      key,
    );
    players.set(pid, { pid, nick, key, score: 0 });
    this.#ranked = null;
  }

  /** Makes room by removing someone who never answered and is not `here`. False if none. */
  dropIdlePlayer(here: ReadonlySet<string>): boolean {
    this.#answered ??= new Set(
      this.#sql
        .exec<{ pid: string }>('SELECT DISTINCT pid FROM quiz_answers')
        .toArray()
        .map(({ pid }) => pid),
    );
    const players = this.#load();
    for (const pid of players.keys()) {
      if (here.has(pid) || this.#answered.has(pid)) continue;
      this.#write('DELETE FROM quiz_players WHERE pid = ?', pid);
      players.delete(pid);
      this.#ranked = null;
      return true;
    }
    return false;
  }

  playerCount(): number {
    return this.#load().size;
  }

  /** Everyone with their place, from the top. */
  ranking(): QuizPlayer[] {
    return [...this.#places().values()];
  }

  player(pid: string): QuizPlayer | null {
    return this.#places().get(pid) ?? null;
  }

  /** False when this player had already answered the round: the first answer stays. */
  addAnswer({ round, pid, choice, at, ms, points }: QuizAnswerInput): boolean {
    const answers = this.answers(round);
    if (answers.has(pid)) return false;
    this.#write(
      'INSERT INTO quiz_answers (round_id, pid, choice, at, ms, points) VALUES (?, ?, ?, ?, ?, ?)',
      round,
      pid,
      choice,
      at,
      ms,
      points,
    );
    answers.set(pid, { choice, points });
    this.#answered?.add(pid);
    return true;
  }

  answer(round: string, pid: string): QuizAnswerRow | null {
    return this.answers(round).get(pid) ?? null;
  }

  answers(round: string): Map<string, QuizAnswerRow> {
    let answers = this.#answers.get(round);
    if (!answers) {
      const rows = this.#sql.exec<{ pid: string; choice: number; points: number }>(
        'SELECT pid, choice, points FROM quiz_answers WHERE round_id = ?',
        round,
      );
      answers = new Map(rows.toArray().map(({ pid, choice, points }) => [pid, { choice, points }]));
      this.#answers.set(round, answers);
    }
    return answers;
  }

  answerCount(round: string): number {
    return this.answers(round).size;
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
    // Read again when needed: the table did the sums.
    this.#players = null;
    this.#ranked = null;
  }

  discard(round: string): void {
    this.#write('DELETE FROM quiz_answers WHERE round_id = ?', round);
    this.#answers.delete(round);
  }
}
