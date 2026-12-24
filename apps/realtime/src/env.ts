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
  /** The sign-up check, both or none: `src/auth/signupCheck.ts`. This one is public. */
  TURNSTILE_SITE_KEY?: string;
  /** Secret. */
  TURNSTILE_SECRET?: string;
  /**
   * Secret, optional: where to tell whoever runs the site that many accounts are being opened, see
   * `src/auth/signupWatch.ts`.
   */
  ALERT_WEBHOOK_URL?: string;
  /** `off` serves every slide image from its Durable Object. For servers outside Cloudflare. */
  IMAGE_CACHE?: string;
  /** The bucket for the slide images, all three or none: `src/deck/bucket.ts`. */
  IMAGE_BUCKET_URL?: string;
  IMAGE_BUCKET_KEY_ID?: string;
  /** Secret. */
  IMAGE_BUCKET_SECRET?: string;
  /** Part of the signature. Empty means `auto`, the one of Cloudflare R2. */
  IMAGE_BUCKET_REGION?: string;
  /** Experimental, see `imagesOverSocket`. */
  IMAGES_OVER_WS?: string;
}

/** Slide images also go to the audience over its WebSocket. Off unless the variable says `on`. */
export function imagesOverSocket(env: Env): boolean {
  return env.IMAGES_OVER_WS === 'on';
}

/** The images are in a bucket, not in the Durable Objects. */
export function hasImageBucket(env: Env): boolean {
  return !!(env.IMAGE_BUCKET_URL && env.IMAGE_BUCKET_KEY_ID && env.IMAGE_BUCKET_SECRET);
}

/** Firebase reserves the `demo-` prefix for projects that only exist in the emulators. */
export function isDemoProject(env: Env): boolean {
  return env.FIREBASE_PROJECT_ID?.startsWith('demo-') === true;
}

/**
 * Safety lock: the Worker must refuse to serve anything when this returns false. An emulator
 * variable on a real project would make it trust unsigned tokens, half a bucket would quietly leave
 * the images on the server, and half of the sign-up check would quietly leave sign-up without it.
 */
export function checkEnv(env: Env): boolean {
  const hasEmulatorVar =
    env.FIRESTORE_EMULATOR_HOST !== undefined || env.FIREBASE_AUTH_EMULATOR_HOST !== undefined;
  const hasBucketVar =
    !!env.IMAGE_BUCKET_URL || !!env.IMAGE_BUCKET_KEY_ID || !!env.IMAGE_BUCKET_SECRET;
  const halfCheck = !env.TURNSTILE_SITE_KEY !== !env.TURNSTILE_SECRET;
  return (
    (!hasEmulatorVar || isDemoProject(env)) && (!hasBucketVar || hasImageBucket(env)) && !halfCheck
  );
}

/** True only for a demo project with both emulators configured. */
export function isEmulated(env: Env): boolean {
  return isDemoProject(env) && !!env.FIRESTORE_EMULATOR_HOST && !!env.FIREBASE_AUTH_EMULATOR_HOST;
}
