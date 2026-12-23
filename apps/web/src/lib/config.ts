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
  /** No default: while empty, the pages say that the contact is still to be defined. */
  CONTACT_EMAIL: '',
  /** While empty, visits are not counted and no page asks about it. */
  PUBLIC_ANALYTICS_ID: '',
} as const;

export type ConfigName = keyof typeof DEFAULTS;

export function setting(name: ConfigName, value: string | undefined): string {
  return value?.trim() || DEFAULTS[name];
}

/** The measurement ID of Google Analytics, or null on a site that does not count visits. */
export function analyticsId(value: string): string | null {
  if (!value) return null;
  if (!/^G-[A-Z0-9]{4,20}$/.test(value))
    throw new Error('PUBLIC_ANALYTICS_ID is not like G-ABC123');
  return value;
}

/** The emulator only ever applies to demo projects, whatever the variable says. */
export function authEmulatorOrigin(projectId: string, emulator: string): string | null {
  if (!projectId.startsWith('demo-') || !emulator) return null;
  return new URL(emulator).origin;
}
