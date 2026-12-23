/* The rooms of an account: open one, pair devices, end, delete and read the report. */
import {
  LIMITS,
  roomPhone,
  type EndRoomResponse,
  type PairKind,
  type PairStartResponse,
  type ReportResponse,
  type RoomCreateResponse,
  type RoomDeck,
  type RoomListItem,
  type RoomListResponse,
  type RoomStatusResponse,
} from '@slidezap/protocol';
import { pairStartSchema, roomCreateSchema } from '@slidezap/protocol/schemas';
import type { IdTokenUser } from '../auth/idToken.js';
import { createDb, type Db } from '../db/index.js';
import type { Room } from '../db/rooms.js';
import { assertActive, roomsToday } from '../db/users.js';
import type { Env } from '../env.js';
import { codeOfRoomId, roomIdFor, roomIdForLog } from '../lib/ids.js';
import { quotaStatus } from '../quota/client.js';
import { openRoom, roomStub } from '../room/open.js';
import type { Result } from '../room/rpc.js';
import { settleRoom } from '../room/settle.js';
import { noContent, pathId, requireActive, requireUser } from './account.js';
import { readJson } from './body.js';
import { HttpError, json } from './respond.js';
import type { Handler, RouteContext } from './router.js';

const audienceUrl = (env: Env, code: string) => `${env.APP_ORIGIN}/j/${code}`;

/** A room of the caller, from the path. Everything here goes through the database record. */
async function ownRoom(context: RouteContext, db: Db, uid: string) {
  const id = pathId(context);
  context.log.roomId = roomIdForLog(id);
  const room = await db.rooms.get(uid, id);
  return { room, stub: roomStub(context.env, room.code) };
}

/** An owner call on a room that the database knows: missing there means it has expired. */
function alive<T>(result: Result<T>): T {
  if (result.ok) return result.value;
  throw new HttpError(result.code === 'not_found' ? 'gone' : result.code);
}

const listItem = ({ rev: _rev, ...item }: Room): RoomListItem => item;

/** The frozen copy the live room works from: it never reads the database during the talk. */
function liveDeck(
  detail: Awaited<ReturnType<Db['decks']['forRoom']>>,
  user: IdTokenUser,
): RoomDeck {
  const { deck, links, notes, quiz } = detail;
  const phone = roomPhone(detail.phone, deck.slideCount);
  return {
    deckId: deck.id,
    title: deck.title,
    author: user.name?.slice(0, LIMITS.deckTitle) ?? null,
    plannedMinutes: deck.plannedMinutes,
    theme: deck.settings.theme,
    reactions: deck.settings.reactions,
    slides: deck.slides,
    links: links
      .filter((link) => link.active && link.slide <= deck.slideCount)
      .map(({ id, slide, label, url }) => ({ id, slide, label, url })),
    notes: Object.fromEntries(
      Object.entries(notes).filter(([slide]) => Number(slide) <= deck.slideCount),
    ),
    // A quiz that is off, or has no question, does not exist for the room.
    ...(quiz.enabled && quiz.rounds.length > 0 && { quiz }),
    ...(phone && { phone }),
    ...(deck.settings.download && { download: true }),
  };
}

export const createRoom: Handler = async (context) => {
  const { env, request, log } = context;
  const { user, account, db } = await requireActive(context);
  const { deckId } = await readJson(request, roomCreateSchema);

  // Cheap checks first; the database repeats the limits where simultaneous calls cannot pass.
  if (!user.emailVerified) throw new HttpError('email_not_verified');
  if (!(await db.config.get()).roomsOpen) throw new HttpError('unavailable', 'rooms are closed');
  if ((await quotaStatus(env)).roomsFull) throw new HttpError('quota_reached');
  const detail = await db.decks.forRoom(user.uid, deckId);
  if (detail.deck.imagesState !== 'ready') throw new HttpError('images_missing');
  let current = account;
  if (current.liveRoomId) {
    await settleRoom(env, db, user.uid, current.liveRoomId);
    current = assertActive(await db.users.get(user.uid));
    if (current.liveRoomId) throw new HttpError('room_already_live');
  }
  if (roomsToday(current, Date.now()) >= LIMITS.roomsPerDay) {
    throw new HttpError('rooms_day_limit');
  }

  const opened = await openRoom(env, {
    roomId: roomIdFor,
    ownerUid: user.uid,
    deck: liveDeck(detail, user),
  });
  if (!opened.ok) throw new HttpError(opened.code);
  const { roomId, code } = opened.value;
  log.roomId = roomIdForLog(roomId);
  try {
    const room = { id: roomId, code, deckId, deckRev: detail.deck.rev };
    await db.rooms.create(user.uid, room, Date.now());
  } catch (error) {
    await roomStub(env, code).destroy(roomId);
    throw error;
  }
  return json<RoomCreateResponse>({ id: roomId, code, audienceUrl: opened.value.audienceUrl }, 201);
};

export const listRooms: Handler = async (context) => {
  const { user, account, db } = await requireActive(context);
  if (account.liveRoomId) {
    await settleRoom(context.env, db, user.uid, account.liveRoomId).catch(() => {});
  }
  const rooms = await db.rooms.list(user.uid);
  return json<RoomListResponse>({ rooms: rooms.map(listItem) });
};

export const getRoom: Handler = async (context) => {
  const { user, db } = await requireActive(context);
  const { room, stub } = await ownRoom(context, db, user.uid);
  const live = await stub.liveStatus(room.id);
  const { status, screen, remote } = live.ok
    ? live.value
    : ({ status: 'ended', screen: 'offline', remote: 'offline' } as const);
  const { id, code, deckId, deckTitle } = room;
  return json<RoomStatusResponse>({
    id,
    status,
    code,
    deckId,
    deckTitle,
    audienceUrl: audienceUrl(context.env, code),
    screen,
    remote,
  });
};

async function pairKindOf(context: RouteContext): Promise<PairKind> {
  return (await readJson(context.request, pairStartSchema)).kind;
}

export const startPairing: Handler = async (context) => {
  const { user, db } = await requireActive(context);
  const { room, stub } = await ownRoom(context, db, user.uid);
  const kind = await pairKindOf(context);
  const { secret, expiresAt } = alive(await stub.startPairing(room.id, kind));
  return json<PairStartResponse>(
    kind === 'screen'
      ? { pin: secret, expiresAt }
      : { url: `${context.env.APP_ORIGIN}/remote/${room.code}#${secret}`, expiresAt },
  );
};

export const revokeDevice: Handler = async (context) => {
  const { user, db } = await requireActive(context);
  const { room, stub } = await ownRoom(context, db, user.uid);
  // A room that has expired has nothing left to revoke.
  await stub.revoke(room.id, await pairKindOf(context));
  return noContent();
};

/**
 * Ends a talk. It works with the database down: the live room checks the owner itself, found
 * through the code inside the id, and writes the summary when the database is back.
 */
export const endRoom: Handler = async (context) => {
  const user = await requireUser(context);
  const db = createDb(context.env);
  try {
    assertActive(await db.users.get(user.uid));
  } catch (error) {
    if (!(error instanceof HttpError && error.code === 'unavailable')) throw error;
  }

  const id = pathId(context);
  context.log.roomId = roomIdForLog(id);
  const code = codeOfRoomId(id);
  if (code) {
    const ended = await roomStub(context.env, code).end(id, user.uid);
    if (ended.ok) return json<EndRoomResponse>({ summary: ended.value });
  }
  // Not the caller's live room: either it has expired or it was never theirs.
  const { summary } = await db.rooms.get(user.uid, id);
  if (!summary) throw new HttpError('gone');
  return json<EndRoomResponse>({ summary });
};

export const deleteRoom: Handler = async (context) => {
  const { user, db } = await requireActive(context);
  const { room, stub } = await ownRoom(context, db, user.uid);
  // The page goes first. `not_found` means the code now belongs to another room.
  await stub.destroy(room.id);
  await db.rooms.remove(user.uid, room.id);
  return noContent();
};

export const getReport: Handler = async (context) => {
  const { user, db } = await requireActive(context);
  const id = pathId(context);
  context.log.roomId = roomIdForLog(id);
  const stored = await db.rooms.report(user.uid, id);
  let item = listItem(stored.room);
  let { full } = stored;
  if (!item.summary) {
    // Ended a moment ago, or while the database was down.
    const outcome = await roomStub(context.env, item.code).outcome(id);
    if (outcome.ok && outcome.value) {
      const { full: held, ...ended } = outcome.value;
      item = { ...item, status: 'ended', ...ended };
      full = held ?? null;
    }
  }
  return json<ReportResponse>({ room: item, summary: item.summary, ...(full && { full }) });
};

/** For after a rehearsal, while the room is still live. */
export const resetMetrics: Handler = async (context) => {
  const { user, db } = await requireActive(context);
  const { room, stub } = await ownRoom(context, db, user.uid);
  alive(await stub.resetMetrics(room.id));
  return noContent();
};
