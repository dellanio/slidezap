/*
 * What the daily cleanup and the deletion of an account look for and remove. Unlike the other
 * stores, this one acts on behalf of the service and not of a signed-in account.
 */
import type { ImagesState } from '@slidezap/protocol';
import type { Firestore, Query, StoredDoc, Transaction } from './client.js';
import { deckPath } from './decks.js';
import { reportPath, roomPath } from './rooms.js';

/** `pendingPurges/{deckId}`: images still to be erased. */
export const purgePath = (deckId: string) => `pendingPurges/${deckId}`;

export interface RoomRef {
  id: string;
  ownerUid: string;
  code: string;
}

/** Marks a deck as `purged` and records its images as owed for deletion. */
function purge(tx: Transaction, doc: StoredDoc, deckId: string, now: number): void {
  tx.update(deckPath(deckId), {
    imagesState: 'purged',
    slides: [],
    bytes: 0,
    rev: Number(doc.data['rev']) + 1,
  });
  tx.set(purgePath(deckId), { ownerUid: doc.data['ownerUid'], createdAt: new Date(now) });
}

export function retentionStore(db: Firestore) {
  const find = async (query: Query) => db.query(query);
  const ids = async (query: Query) => (await find(query)).map((doc) => doc.id);
  const rooms = async (query: Query): Promise<RoomRef[]> =>
    (await find(query)).map(({ id, data }) => ({
      id,
      ownerUid: String(data['ownerUid']),
      code: String(data['code']),
    }));
  const remove = async (paths: readonly string[]) => {
    if (paths.length) await db.commit(paths.map((path) => ({ kind: 'delete' as const, path })));
  };
  const ownedBy = (collection: string, value: string, limit: number): Query => ({
    collection,
    where: { field: 'ownerUid', value },
    limit,
  });

  return {
    remove,

    deletingAccounts: (limit: number) =>
      ids({ collection: 'users', where: { field: 'status', value: 'deleting' }, limit }),

    roomsOf: (uid: string, limit: number) => rooms(ownedBy('rooms', uid, limit)),
    decksOf: (uid: string, limit: number) => ids(ownedBy('decks', uid, limit)),
    purgesOf: (uid: string, limit: number) => ids(ownedBy('pendingPurges', uid, limit)),
    reportsAbout: (uid: string, limit: number) => ids(ownedBy('abuseReports', uid, limit)),
    invitesOf: (uid: string, limit: number) =>
      ids({ collection: 'invites', where: { field: 'usedBy', value: uid }, limit }),

    deleteRooms: (roomIds: readonly string[]) =>
      remove(roomIds.flatMap((id) => [reportPath(id), roomPath(id)])),

    deleteDecks: (deckIds: readonly string[]) =>
      remove(
        deckIds.flatMap((id) => [
          ...['links', 'notes', 'quiz', 'phone'].map((name) => `${deckPath(id)}/private/${name}`),
          deckPath(id),
        ]),
      ),

    pendingPurges: (limit: number) =>
      ids({ collection: 'pendingPurges', where: [], orderBy: 'createdAt', ascending: true, limit }),

    dropPurge: (deckId: string) => remove([purgePath(deckId)]),

    /** Null when the deck is gone. */
    async deckState(deckId: string): Promise<ImagesState | null> {
      const [doc] = await db.get([deckPath(deckId)]);
      return doc ? (doc.data['imagesState'] as ImagesState) : null;
    },

    expiredRooms: (now: number, limit: number) =>
      ids({
        collection: 'rooms',
        where: [
          { field: 'status', value: 'ended' },
          { field: 'reportUntil', op: 'LESS_THAN', value: new Date(now) },
        ],
        orderBy: 'reportUntil',
        ascending: true,
        limit,
      }),

    liveRooms: (limit: number) =>
      rooms({ collection: 'rooms', where: { field: 'status', value: 'live' }, limit }),

    /** Decks in `state` that nobody has used since `before`. */
    staleDecks: (state: ImagesState, before: number, limit: number) =>
      ids({
        collection: 'decks',
        where: [
          { field: 'imagesState', value: state },
          { field: 'lastUsedAt', op: 'LESS_THAN', value: new Date(before) },
        ],
        orderBy: 'lastUsedAt',
        ascending: true,
        limit,
      }),

    /**
     * Marks an unused deck as `purged` and records its images as owed for deletion. False when
     * the deck was used or deleted since it was found.
     */
    markPurged(deckId: string, before: number, now: number): Promise<boolean> {
      return db.transaction(async (tx) => {
        const [doc] = await tx.get(deckPath(deckId));
        const usedAt = doc?.data['lastUsedAt'];
        if (!doc || !(usedAt instanceof Date) || usedAt.getTime() >= before) return false;
        purge(tx, doc, deckId, now);
        return true;
      });
    },

    /** The same, on the word of the operator and however recently used. False when gone. */
    takeImagesDown(deckId: string, now: number): Promise<boolean> {
      return db.transaction(async (tx) => {
        const [doc] = await tx.get(deckPath(deckId));
        if (!doc) return false;
        purge(tx, doc, deckId, now);
        return true;
      });
    },
  };
}
