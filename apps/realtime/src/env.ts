import type { DeckDO } from './deck/DeckDO.js';
import type { QuotaDO } from './quota/QuotaDO.js';
import type { RoomDO } from './room/RoomDO.js';

export interface Env {
  ASSETS: Fetcher;
  ROOM: DurableObjectNamespace<RoomDO>;
  DECK: DurableObjectNamespace<DeckDO>;
  QUOTA: DurableObjectNamespace<QuotaDO>;
  MISS_LIMIT: RateLimit;
  API_LIMIT: RateLimit;
  FLAG_LIMIT: RateLimit;
  FIREBASE_PROJECT_ID: string;
  APP_ORIGIN: string;
  /** Secret: service account JSON. */
  FIREBASE_SERVICE_ACCOUNT?: string;
  /** Local only. */
  FIRESTORE_EMULATOR_HOST?: string;
  /** Local only. */
  FIREBASE_AUTH_EMULATOR_HOST?: string;
  /** `off` serves every slide image from its Durable Object. For servers outside Cloudflare. */
  IMAGE_CACHE?: string;
  /** Experimental, see `imagesOverSocket`. */
  IMAGES_OVER_WS?: string;
}

/** Slide images also go to the audience over its WebSocket. Off unless the variable says `on`. */
export function imagesOverSocket(env: Env): boolean {
  return env.IMAGES_OVER_WS === 'on';
}

/** Firebase reserves the `demo-` prefix for projects that only exist in the emulators. */
export function isDemoProject(env: Env): boolean {
  return env.FIREBASE_PROJECT_ID?.startsWith('demo-') === true;
}

/**
 * Safety lock: an emulator variable on a real project would make the Worker trust unsigned
 * tokens, so the Worker must refuse to serve anything when this returns false.
 */
export function checkEnv(env: Env): boolean {
  const hasEmulatorVar =
    env.FIRESTORE_EMULATOR_HOST !== undefined || env.FIREBASE_AUTH_EMULATOR_HOST !== undefined;
  return !hasEmulatorVar || isDemoProject(env);
}

/** True only for a demo project with both emulators configured. */
export function isEmulated(env: Env): boolean {
  return isDemoProject(env) && !!env.FIRESTORE_EMULATOR_HOST && !!env.FIREBASE_AUTH_EMULATOR_HOST;
}
