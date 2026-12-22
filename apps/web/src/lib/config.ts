/**
 * The only place that holds the site's build-time configuration. A variable that is missing or
 * empty falls back to the demo value of the Firebase emulators, so a clone builds and runs as is.
 * Read by `src/env.ts` and by `scripts/postbuild.mjs`.
 */
export const DEFAULTS = {
  PUBLIC_FIREBASE_PROJECT_ID: 'demo-slidezap',
  PUBLIC_FIREBASE_API_KEY: 'demo-key',
  PUBLIC_FIREBASE_AUTH_DOMAIN: 'localhost',
  PUBLIC_FIREBASE_APP_ID: 'demo-app',
  PUBLIC_FIREBASE_AUTH_EMULATOR: 'http://127.0.0.1:9099',
  PUBLIC_GOOGLE_LOGIN: 'off',
  /** Address of the site, for the tags and files that need a full one. No trailing slash. */
  APP_ORIGIN: 'http://localhost:8790',
  /**
   * Where the server is, in Portuguese and in English, for a site outside Cloudflare. The privacy
   * policy names it. While empty, it says that the site runs at Cloudflare.
   */
  SERVER_PLACE: '',
  SERVER_PLACE_EN: '',
  /** The same for the slide images, when the Worker keeps them in a bucket (`IMAGE_BUCKET_URL`). */
  IMAGES_PLACE: '',
  IMAGES_PLACE_EN: '',
  /** No default: while empty, the pages say that the contact is still to be defined. */
  CONTACT_EMAIL: '',
} as const;

export type ConfigName = keyof typeof DEFAULTS;

export function setting(name: ConfigName, value: string | undefined): string {
  return value?.trim() || DEFAULTS[name];
}

/** The emulator only ever applies to demo projects, whatever the variable says. */
export function authEmulatorOrigin(projectId: string, emulator: string): string | null {
  if (!projectId.startsWith('demo-') || !emulator) return null;
  return new URL(emulator).origin;
}
