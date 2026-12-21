/*
 * Rooms without accounts, for local development and browser tests. These routes only exist on a
 * demo project with the emulators configured, and go away once rooms are opened from accounts.
 */
import {
  IMAGE_SIZES,
  LIMITS,
  parseLinkUrl,
  REACTION_KINDS,
  THEMES,
  type RoomDeck,
} from '@slidezap/protocol';
import * as v from 'valibot';
import { isEmulated, type Env } from '../env.js';
import { imageHash } from '../lib/crypto.js';
import { openRoom, roomStub } from '../room/open.js';
import { readJson } from './body.js';
import { errorResponse, HttpError, json } from './respond.js';
import { findRoom, unwrap } from './room.js';
import type { Handler } from './router.js';

const BODY_BYTES = 32 * 1024 * 1024;

const integer = (min: number, max: number) =>
  v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));
const hash = v.pipe(v.string(), v.regex(/^[0-9a-f]{32}$/));
const id = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{1,64}$/));
const slideNumber = integer(1, LIMITS.slidesPerDeck);

const roomDeck = v.strictObject({
  deckId: id,
  title: v.pipe(v.string(), v.minLength(1), v.maxLength(LIMITS.deckTitle)),
  author: v.nullable(v.pipe(v.string(), v.maxLength(LIMITS.deckTitle))),
  plannedMinutes: v.nullable(integer(1, LIMITS.plannedMinutes)),
  theme: v.picklist(THEMES),
  reactions: v.pipe(v.array(v.picklist(REACTION_KINDS)), v.maxLength(LIMITS.reactionsPerDeck)),
  slides: v.pipe(
    v.array(
      v.strictObject({
        n: slideNumber,
        title: v.pipe(v.string(), v.maxLength(LIMITS.slideTitle)),
        w: integer(1, 20_000),
        h: integer(1, 20_000),
        h1280: hash,
        h1920: hash,
      }),
    ),
    v.minLength(1),
    v.maxLength(LIMITS.slidesPerDeck),
    v.check((slides) => slides.every((slide, i) => slide.n === i + 1), 'Slides out of order'),
  ),
  links: v.pipe(
    v.array(
      v.strictObject({
        id: v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{1,32}$/)),
        slide: slideNumber,
        label: v.pipe(v.string(), v.minLength(1), v.maxLength(LIMITS.linkLabel)),
        url: v.pipe(v.string(), v.transform(parseLinkUrl), v.string()),
      }),
    ),
    v.maxLength(LIMITS.linksPerDeck),
  ),
  notes: v.record(v.string(), v.pipe(v.string(), v.maxLength(LIMITS.notesPerSlide))),
}) satisfies v.GenericSchema<unknown, RoomDeck>;

const devRoom = v.strictObject({
  deck: roomDeck,
  images: v.pipe(
    v.array(
      v.strictObject({
        n: slideNumber,
        size: v.picklist(IMAGE_SIZES),
        hash,
        base64: v.pipe(v.string(), v.base64()),
      }),
    ),
    v.maxLength(LIMITS.slidesPerDeck * IMAGE_SIZES.length),
  ),
});

function emulatorOnly(env: Env, handle: () => Promise<Response>): Promise<Response> | Response {
  return isEmulated(env) ? handle() : errorResponse('not_found');
}

function decode(base64: string): ArrayBuffer {
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)).buffer;
}

export const createDevRoom: Handler = ({ request, env, log }) =>
  emulatorOnly(env, async () => {
    const { deck, images } = await readJson(request, devRoom, BODY_BYTES);
    const store = env.DECK.get(env.DECK.idFromName(deck.deckId));
    for (const { n, size, hash: expected, base64 } of images) {
      const data = decode(base64);
      if (data.byteLength > LIMITS.imageBytes || (await imageHash(data)) !== expected) {
        throw new HttpError('invalid_input', 'image does not match its hash or is too large');
      }
      await store.put({ n, size, hash: expected, data });
    }

    const roomId = crypto.randomUUID();
    log.roomId = roomId;
    const { code, audienceUrl } = await unwrap(
      await openRoom(env, { roomId, ownerUid: 'dev', deck }),
      request,
      env,
    );
    const room = roomStub(env, code);
    const screen = await unwrap(await room.startPairing(roomId, 'screen'), request, env);
    const remote = await unwrap(await room.startPairing(roomId, 'remote'), request, env);
    return json(
      {
        id: roomId,
        code,
        audienceUrl,
        screenPin: screen.secret,
        remoteUrl: `${env.APP_ORIGIN}/remote/${code}#${remote.secret}`,
      },
      201,
    );
  });

export const endDevRoom: Handler = ({ request, env, params, log }) =>
  emulatorOnly(env, async () => {
    const room = await findRoom(params['code'] ?? '', request, env);
    const roomId = await unwrap(await room.identify(), request, env);
    log.roomId = roomId;
    return json({ summary: await unwrap(await room.end(roomId), request, env) });
  });
