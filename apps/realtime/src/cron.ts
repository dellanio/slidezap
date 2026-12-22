/* The daily cleanup: whatever expired or was left half done, a few items at a time. */
import { createDb, type Db } from './db/index.js';
import type { Env } from './env.js';
import { logCleanup, type CleanupLog } from './lib/log.js';
import { roomStub } from './room/open.js';
import { eraseAccount } from './retention/account.js';
import { Budget, type Limits } from './retention/budget.js';
import { settlePurge } from './retention/decks.js';

const UNUSED_DECK_MS = 90 * 24 * 60 * 60 * 1000;
/** Under the 50 outgoing calls of an invocation, with room for retries of the last item. */
const LIMITS: Limits = { items: 20, requests: 42 };
/** Items kept back so that expired reports cannot crowd out unused presentations. */
const KEPT_FOR_DECKS = 5;
/** Live rooms looked at; only those whose talk is over count as items. */
const LIVE_LOOKED_AT = 50;

type Counts = CleanupLog['removed'];

interface Run {
  env: Env;
  db: Db;
  now: number;
  budget: Budget;
  removed: Counts;
  failed: number;
}

/** One item. A failure is counted and left for tomorrow, so it cannot stop the others. */
async function attempt(run: Run, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch {
    run.failed += 1;
  }
}

/** Accounts whose owner asked to be deleted and did not get to the end. */
async function accounts(run: Run): Promise<void> {
  const { env, db, budget } = run;
  if (!budget.fits(8)) return;
  for (const uid of await db.retention.deletingAccounts(budget.itemsLeft)) {
    if (!budget.fits(8)) return;
    await attempt(run, async () => {
      if (!(await eraseAccount(env, db, uid, budget))) return;
      budget.spend();
      run.removed.accounts += 1;
    });
  }
}

/** Images of deleted or unused presentations that could not be erased at the time. */
async function purges(run: Run): Promise<void> {
  const { env, db, budget } = run;
  if (!budget.fits(3)) return;
  for (const deckId of await db.retention.pendingPurges(budget.itemsLeft)) {
    if (!budget.fits(3)) return;
    budget.spend();
    await attempt(run, async () => {
      await settlePurge(env, db, deckId);
      run.removed.purges += 1;
    });
  }
}

/** Talks that are over while the database still calls them live. */
async function stuckRooms(run: Run): Promise<void> {
  const { env, db, budget, now } = run;
  if (!budget.fits(4)) return;
  for (const room of await db.retention.liveRooms(LIVE_LOOKED_AT)) {
    if (!budget.fits(4)) return;
    await attempt(run, async () => {
      const result = await roomStub(env, room.code).outcome(room.id);
      // A value of null: the talk really is going on.
      if (result.ok && !result.value) return;
      budget.spend();
      await db.rooms.end(room.ownerUid, room.id, result.ok ? result.value : null, now);
      run.removed.stuckRooms += 1;
    });
  }
}

/** Summaries and reports past their twelve months, in one write. */
async function reports(run: Run): Promise<void> {
  const { db, budget, now } = run;
  const limit = budget.itemsLeft - KEPT_FOR_DECKS;
  if (limit < 1 || !budget.fits(2)) return;
  await attempt(run, async () => {
    const roomIds = await db.retention.expiredRooms(now, limit);
    await db.retention.deleteRooms(roomIds);
    budget.spend(roomIds.length);
    run.removed.reports += roomIds.length;
  });
}

/** Images nobody used for 90 days. Links and notes stay, and the PDF can be sent again. */
async function unusedDecks(run: Run): Promise<void> {
  const { env, db, budget, now } = run;
  const before = now - UNUSED_DECK_MS;
  for (const state of ['ready', 'uploading'] as const) {
    if (!budget.fits(8)) return;
    for (const deckId of await db.retention.staleDecks(state, before, budget.itemsLeft)) {
      if (!budget.fits(7)) return;
      budget.spend();
      await attempt(run, async () => {
        if (!(await db.retention.markPurged(deckId, before, now))) return;
        await settlePurge(env, db, deckId);
        run.removed.decks += 1;
      });
    }
  }
}

export async function runDailyCleanup(
  env: Env,
  now = Date.now(),
  limits: Limits = LIMITS,
): Promise<CleanupLog> {
  const db = createDb(env);
  const run: Run = {
    env,
    db,
    now,
    budget: new Budget(limits, db.requests),
    removed: { accounts: 0, purges: 0, stuckRooms: 0, reports: 0, decks: 0 },
    failed: 0,
  };
  // Deletions that were asked for come first.
  for (const step of [accounts, purges, stuckRooms, reports, unusedDecks]) {
    await attempt(run, () => step(run));
  }
  const log = { removed: run.removed, failed: run.failed, requests: db.requests() };
  logCleanup(log);
  return log;
}
