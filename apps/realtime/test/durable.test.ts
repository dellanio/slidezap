import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { migrate, schemaVersion } from '../src/lib/migrate.js';

function tables(sql: SqlStorage): string[] {
  const rows = sql.exec<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY name",
  );
  return rows.toArray().map((row) => row.name);
}

const CASES = [
  {
    name: 'RoomDO',
    stub: () => env.ROOM.get(env.ROOM.idFromName('ABCD')),
    expected: [
      'clicks',
      'deck',
      'meta',
      'pairing',
      'participants',
      'polls',
      'presence',
      'reactions',
      'room',
      'timers',
      'tokens',
      'votes',
    ],
  },
  {
    name: 'DeckDO',
    stub: () => env.DECK.get(env.DECK.idFromName('deck-1')),
    expected: ['images', 'meta'],
  },
  {
    name: 'QuotaDO',
    stub: () => env.QUOTA.get(env.QUOTA.idFromName('global')),
    expected: ['days', 'meta', 'storage'],
  },
];

describe.each(CASES)('$name', ({ stub, expected }) => {
  it('creates its schema only when asked to', async () => {
    const object = stub();
    await runInDurableObject(object, (_instance, state) => {
      expect(tables(state.storage.sql)).toEqual([]);
      expect(schemaVersion(state.storage.sql)).toBe(0);
    });

    await object.ensureSchema();
    await object.ensureSchema();
    await evictDurableObject(object);

    await runInDurableObject(object, (_instance, state) => {
      expect(tables(state.storage.sql)).toEqual(expected);
      expect(schemaVersion(state.storage.sql)).toBe(1);
    });
  });
});

describe('migrate', () => {
  it('applies only the versions that are missing', async () => {
    const object = env.DECK.get(env.DECK.idFromName('upgrade'));
    await runInDurableObject(object, (_instance, state) => {
      const first = ['CREATE TABLE a (x INTEGER)'];
      migrate(state.storage, [first]);
      migrate(state.storage, [first, ['CREATE TABLE b (x INTEGER)']]);
      expect(tables(state.storage.sql)).toEqual(['a', 'b', 'meta']);
      expect(schemaVersion(state.storage.sql)).toBe(2);
    });
  });
});
