/* The slide images of a deck: what is stored, sending one, and closing the upload. */
import {
  IMAGE_SIZES,
  LIMITS,
  type DeckImagesResponse,
  type DeckResponse,
  type ImageSize,
  type ImageUploadResponse,
  type SlideImage,
} from '@slidezap/protocol';
import { deckFinishSchema } from '@slidezap/protocol/schemas';
import { sha256Hex } from '../lib/crypto.js';
import { quotaStatus, quotaStub } from '../quota/client.js';
import { deckImagesStub } from '../retention/decks.js';
import { settleRoom } from '../room/settle.js';
import { pathId, requireActive } from './account.js';
import { readBytes, readJson } from './body.js';
import { HttpError, json } from './respond.js';
import type { Handler } from './router.js';

const SHA256 = /^[0-9a-f]{64}$/;
const SLIDE = /^[1-9]\d{0,2}$/;

export const listImages: Handler = async (context) => {
  const { user, db } = await requireActive(context);
  const deck = await db.decks.get(user.uid, pathId(context));
  const images = await deckImagesStub(context.env, deck.id).list();
  return json<DeckImagesResponse>({ present: images.map(({ n, size }) => [n, size]) });
};

/** The container header only: `RIFF`, four bytes of length, `WEBP`. */
function isWebp(data: ArrayBuffer): boolean {
  if (data.byteLength < 12) return false;
  const text = (at: number) => String.fromCharCode(...new Uint8Array(data, at, 4));
  return text(0) === 'RIFF' && text(8) === 'WEBP';
}

export const putImage: Handler = async (context) => {
  const { request, env, params } = context;
  const { user, account, db } = await requireActive(context, {
    rateLimit: false,
    confirmed: true,
  });
  const deck = await db.decks.get(user.uid, pathId(context));
  if (!(await db.config.get()).uploadsOpen) {
    throw new HttpError('unavailable', 'uploads are closed');
  }

  const n = SLIDE.test(params['n'] ?? '') ? Number(params['n']) : 0;
  const size: ImageSize | undefined = IMAGE_SIZES.find((known) => String(known) === params['size']);
  if (n < 1 || n > deck.slideCount || !size) {
    throw new HttpError('invalid_input', 'no such slide image');
  }
  if (request.headers.get('content-type')?.toLowerCase() !== 'image/webp') {
    throw new HttpError('unsupported_media');
  }
  const declared = request.headers.get('x-content-sha256')?.toLowerCase() ?? '';
  if (!SHA256.test(declared)) throw new HttpError('invalid_input', 'missing X-Content-SHA256');

  const data = await readBytes(request, LIMITS.imageBytes);
  if (!isWebp(data)) throw new HttpError('unsupported_media');
  const digest = await sha256Hex(data);
  if (digest !== declared) throw new HttpError('invalid_input', 'image does not match its hash');

  const hash = digest.slice(0, 32);
  const answer = () => json<ImageUploadResponse>({ hash, bytes: data.byteLength });
  const images = deckImagesStub(env, deck.id);
  if ((await images.slot(n, size))?.hash === hash) return answer();

  // A new image for a finished or purged deck means its PDF is being sent again.
  if (deck.imagesState !== 'uploading') {
    if ((await quotaStatus(env)).storageFull) throw new HttpError('quota_reached');
    if (account.liveRoomId) await settleRoom(env, db, user.uid, account.liveRoomId);
    await db.decks.reopen(user.uid, deck.id, Date.now());
  }
  const stored = await images.put({ n, size, hash, data });
  if (stored.retired) throw new HttpError('not_found');
  if (stored.full) throw new HttpError('too_large', 'the presentation is past its size limit');
  if (stored.grownTo) {
    await quotaStub(env)
      .growDeck(deck.id, stored.grownTo)
      .catch(() => {});
  }
  return answer();
};

export const finishDeck: Handler = async (context) => {
  const { user, db } = await requireActive(context, { confirmed: true });
  const deckId = pathId(context);
  const { slides } = await readJson(context.request, deckFinishSchema);
  const deck = await db.decks.get(user.uid, deckId);
  // The schema refuses repeats, so the right count within range means every slide once.
  if (slides.length !== deck.slideCount || slides.some((slide) => slide.n > deck.slideCount)) {
    throw new HttpError('invalid_input', 'slides do not match the slide count');
  }

  const images = deckImagesStub(context.env, deckId);
  const stored = new Map((await images.list()).map((image) => [`${image.n}:${image.size}`, image]));
  let bytes = 0;
  const complete: SlideImage[] = [...slides]
    .sort((a, b) => a.n - b.n)
    .map((slide) => {
      const small = stored.get(`${slide.n}:1280`);
      const large = stored.get(`${slide.n}:1920`);
      if (!small || !large) throw new HttpError('images_missing');
      bytes += small.bytes + large.bytes;
      return { ...slide, h1280: small.hash, h1920: large.hash };
    });
  if (bytes > LIMITS.deckBytes) throw new HttpError('too_large');

  const finished = await db.decks.finish(user.uid, deckId, complete, bytes, Date.now());
  await quotaStub(context.env)
    .setDeck(deckId, bytes)
    .catch(() => {});
  // What stays behind if this fails goes with the next upload, or with the deck.
  context.ctx.waitUntil(images.tidy().catch(() => {}));
  return json<DeckResponse>({ deck: finished });
};
