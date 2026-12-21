import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, loadEnv, type Plugin } from 'vite';

/** Records which modules ended up in each client chunk, for `scripts/budgets.mjs`. */
function chunkModules(): Plugin {
  return {
    name: 'slidezap-chunk-modules',
    apply: 'build',
    applyToEnvironment: (environment) => environment.name === 'client',
    writeBundle(_options, bundle) {
      const chunks: Record<string, string[]> = {};
      for (const [file, output] of Object.entries(bundle)) {
        if (output.type === 'chunk') chunks[file] = output.moduleIds;
      }
      mkdirSync(resolve('.svelte-kit'), { recursive: true });
      writeFileSync(resolve('.svelte-kit/chunk-modules.json'), JSON.stringify(chunks));
    },
  };
}

export default defineConfig(({ mode }) => {
  const api = loadEnv(mode, '../..', 'DEV_').DEV_API || 'http://localhost:8787';
  return {
    plugins: [
      sveltekit({
        adapter: adapter({ fallback: '200.html' }),
        env: { dir: '../..' },
        // Without this a component that uses no rune pulls Svelte's legacy mode into the bundle.
        compilerOptions: {
          runes: ({ filename }) => (filename.includes('node_modules') ? undefined : true),
        },
      }),
      chunkModules(),
    ],
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': api,
        '/ws': { target: api, ws: true },
        '/img': api,
        '/__/auth': api,
      },
    },
  };
});
