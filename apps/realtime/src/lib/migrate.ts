import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../env.js';

/** One entry per schema version: the statements that upgrade from the version before it. */
export type Migrations = readonly (readonly string[])[];

/** Reads only, so asking never creates anything. Zero means the object has no schema. */
export function schemaVersion(sql: SqlStorage): number {
  const meta = sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'meta'");
  if (meta.toArray().length === 0) return 0;
  const rows = sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = 'schema_version'");
  return Number(rows.toArray()[0]?.value ?? 0);
}

export function migrate(storage: DurableObjectStorage, migrations: Migrations): void {
  const current = schemaVersion(storage.sql);
  if (current >= migrations.length) return;
  storage.transactionSync(() => {
    storage.sql.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)');
    for (const statement of migrations.slice(current).flat()) storage.sql.exec(statement);
    storage.sql.exec(
      "INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', ?)",
      String(migrations.length),
    );
  });
}

/**
 * Base of the SQLite Durable Objects. Existing databases are upgraded on start; a new one is
 * only created by `ensureSchema()`, which must run before the first write. Addressing an
 * object that does not exist (a mistyped room code) therefore costs no row written.
 */
export class SqliteObject extends DurableObject<Env> {
  readonly #migrations: Migrations;

  constructor(ctx: DurableObjectState, env: Env, migrations: Migrations) {
    super(ctx, env);
    this.#migrations = migrations;
    void ctx.blockConcurrencyWhile(async () => {
      if (schemaVersion(ctx.storage.sql) > 0) migrate(ctx.storage, migrations);
    });
  }

  ensureSchema(): void {
    migrate(this.ctx.storage, this.#migrations);
  }
}
