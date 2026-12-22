/*
 * `rooms/{roomId}` and `rooms/{roomId}/report/full`: the permanent record of a talk. Another
 * account's room does not exist.
 */
import {
  LIMITS,
  type ReportLink,
  type ReportPoint,
  type QuizReport,
  type ReportSlide,
  type RoomListItem,
  type RoomReport,
  type RoomSummary,
} from '@slidezap/protocol';
import { HttpError } from '../http/respond.js';
import type { RoomOutcome } from '../room/rpc.js';
import type { Firestore, StoredDoc } from './client.js';
import { deckPath, ownedDeck } from './decks.js';
import { assertActive, brasiliaDay, roomsToday, toAccount, userPath } from './users.js';
import { millis } from './values.js';

const LIST_MAX = 10;
const REPORT_MONTHS = 12;

export interface Room extends RoomListItem {
  rev: number;
}

export interface NewRoom {
  id: string;
  code: string;
  deckId: string;
  /** The revision the live room was copied from. */
  deckRev: number;
}

export const roomPath = (roomId: string) => `rooms/${roomId}`;
export const reportPath = (roomId: string) => `${roomPath(roomId)}/report/full`;

function toReport({ data }: StoredDoc): RoomReport {
  return {
    startedAt: Number(data['startedAt']),
    stepSeconds: Number(data['stepSeconds']),
    slides: data['slides'] as ReportSlide[],
    timeline: data['timeline'] as ReportPoint[],
    links: data['links'] as ReportLink[],
    ...(data['quiz'] !== undefined && { quiz: data['quiz'] as QuizReport }),
  };
}

function toRoom({ id, data }: StoredDoc): Room {
  return {
    id,
    code: String(data['code']),
    deckId: String(data['deckId']),
    deckTitle: String(data['deckTitle']),
    status: data['status'] === 'live' ? 'live' : 'ended',
    createdAt: millis(data['createdAt']) ?? 0,
    endedAt: millis(data['endedAt']),
    linksUntil: millis(data['linksUntil']),
    summary: (data['summary'] as RoomSummary | null | undefined) ?? null,
    rev: Number(data['rev']),
  };
}

function monthsLater(time: number, months: number): Date {
  const date = new Date(time);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date;
}

export function roomStore(db: Firestore) {
  /** The room, or null when there is none of this account under that id. */
  async function find(uid: string, roomId: string): Promise<Room | null> {
    const [doc] = await db.get([roomPath(roomId)]);
    return doc && doc.data['ownerUid'] === uid ? toRoom(doc) : null;
  }

  return {
    find,

    /** For the operator: the room whoever owns it. */
    async forOperator(
      roomId: string,
    ): Promise<{ ownerUid: string; code: string; deckId: string } | null> {
      const [doc] = await db.get([roomPath(roomId)]);
      return doc
        ? {
            ownerUid: String(doc.data['ownerUid']),
            code: String(doc.data['code']),
            deckId: String(doc.data['deckId']),
          }
        : null;
    },

    /** A talk taken off the air: over, without a links page, and freeing its account. */
    takeDown(uid: string, roomId: string, outcome: RoomOutcome | null, now: number): Promise<void> {
      return db.transaction(async (tx) => {
        const [user, doc] = await tx.get(userPath(uid), roomPath(roomId));
        const account = user ? toAccount(user) : null;
        if (account?.liveRoomId === roomId) {
          tx.update(userPath(uid), { liveRoomId: null, rev: account.rev + 1 });
        }
        if (!doc || doc.data['ownerUid'] !== uid) return;
        const room = toRoom(doc);
        const endedAt = room.endedAt ?? outcome?.endedAt ?? now;
        tx.update(roomPath(roomId), {
          status: 'ended',
          endedAt: new Date(endedAt),
          linksUntil: null,
          reportUntil: monthsLater(endedAt, REPORT_MONTHS),
          summary: room.summary ?? outcome?.summary ?? null,
          rev: room.rev + 1,
        });
        if (!room.summary && outcome?.full) tx.set(reportPath(roomId), outcome.full);
      });
    },

    async get(uid: string, roomId: string): Promise<Room> {
      const room = await find(uid, roomId);
      if (!room) throw new HttpError('not_found');
      return room;
    },

    /** The room and, when one was recorded, its detailed report. */
    async report(uid: string, roomId: string): Promise<{ room: Room; full: RoomReport | null }> {
      const [doc, report] = await db.get([roomPath(roomId), reportPath(roomId)]);
      if (!doc || doc.data['ownerUid'] !== uid) throw new HttpError('not_found');
      return { room: toRoom(doc), full: report ? toReport(report) : null };
    },

    async list(uid: string): Promise<Room[]> {
      const docs = await db.query({
        collection: 'rooms',
        where: { field: 'ownerUid', value: uid },
        orderBy: 'createdAt',
        limit: LIST_MAX,
      });
      return docs.map(toRoom);
    },

    /**
     * Records a room that has just opened. The limits are checked here, where simultaneous
     * calls cannot pass them.
     */
    create(uid: string, room: NewRoom, now: number): Promise<void> {
      return db.transaction(async (tx) => {
        const [user, doc = null] = await tx.get(userPath(uid), deckPath(room.deckId));
        const account = assertActive(user ? toAccount(user) : null);
        if (account.liveRoomId) throw new HttpError('room_already_live');
        const today = roomsToday(account, now);
        if (today >= LIMITS.roomsPerDay) throw new HttpError('rooms_day_limit');
        const deck = ownedDeck(doc, uid);
        if (deck.imagesState !== 'ready') throw new HttpError('images_missing');
        if (deck.rev !== room.deckRev) throw new HttpError('conflict');

        tx.create(roomPath(room.id), {
          ownerUid: uid,
          deckId: room.deckId,
          deckTitle: deck.title,
          code: room.code,
          status: 'live',
          createdAt: new Date(now),
          endedAt: null,
          linksUntil: null,
          reportUntil: null,
          summary: null,
          rev: 1,
        });
        tx.update(userPath(uid), {
          liveRoomId: room.id,
          roomsDay: { day: brasiliaDay(now), count: today + 1 },
          rev: account.rev + 1,
        });
        tx.update(deckPath(room.deckId), { lastUsedAt: new Date(now), rev: deck.rev + 1 });
      });
    },

    /**
     * Marks a talk as over and frees the account to open another. `outcome` is null when the
     * live room is gone and nothing is known about it. Repeating changes nothing, a summary
     * arriving later is still recorded, and a deleted room is not brought back.
     */
    end(uid: string, roomId: string, outcome: RoomOutcome | null, now: number): Promise<void> {
      return db.transaction(async (tx) => {
        const [user, doc] = await tx.get(userPath(uid), roomPath(roomId));
        const account = user ? toAccount(user) : null;
        if (account?.liveRoomId === roomId) {
          tx.update(userPath(uid), { liveRoomId: null, rev: account.rev + 1 });
        }
        if (!doc || doc.data['ownerUid'] !== uid) return;
        const room = toRoom(doc);
        if (room.status === 'ended' && (room.summary || !outcome)) return;

        const endedAt = outcome?.endedAt ?? room.endedAt ?? now;
        // Already over without a summary: its links page is gone, and a late one brings no page back.
        const linksUntil = room.status === 'ended' ? room.linksUntil : outcome?.linksUntil;
        tx.update(roomPath(roomId), {
          status: 'ended',
          endedAt: new Date(endedAt),
          linksUntil: linksUntil ? new Date(linksUntil) : null,
          reportUntil: monthsLater(endedAt, REPORT_MONTHS),
          summary: outcome?.summary ?? null,
          rev: room.rev + 1,
        });
        if (outcome?.full) tx.set(reportPath(roomId), outcome.full);
      });
    },

    /** Deletes the record and the report of a room. */
    remove(uid: string, roomId: string): Promise<void> {
      return db.transaction(async (tx) => {
        const [user, doc] = await tx.get(userPath(uid), roomPath(roomId));
        if (!doc || doc.data['ownerUid'] !== uid) throw new HttpError('not_found');
        const account = user ? toAccount(user) : null;
        if (account?.liveRoomId === roomId) {
          tx.update(userPath(uid), { liveRoomId: null, rev: account.rev + 1 });
        }
        tx.delete(reportPath(roomId));
        tx.delete(roomPath(roomId));
      });
    },
  };
}
