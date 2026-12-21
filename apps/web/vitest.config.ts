import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The SvelteKit plugin is left out: the tests cover plain modules and components that do not
  // depend on the app router.
  plugins: [svelte({ configFile: false })],
  test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'], environment: 'node' },
});
