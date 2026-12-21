import { mkdirSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// The asset directory of wrangler.jsonc must exist, even when the site was not built.
mkdirSync(new URL('../web/build', import.meta.url), { recursive: true });

/** The operator's scripts, run as commands against the emulators and a local Worker. */
export default defineConfig({
  test: {
    include: ['test-scripts/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
