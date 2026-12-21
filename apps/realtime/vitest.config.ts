import { mkdirSync } from 'node:fs';
import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// The asset directory of wrangler.jsonc must exist, even when the site was not built.
mkdirSync(new URL('../web/build', import.meta.url), { recursive: true });

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        // Emulator values replace the production vars of wrangler.jsonc.
        bindings: {
          FIREBASE_PROJECT_ID: 'demo-slidezap',
          APP_ORIGIN: 'http://localhost:8787',
          FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080',
          FIREBASE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099',
        },
      },
    }),
  ],
});
