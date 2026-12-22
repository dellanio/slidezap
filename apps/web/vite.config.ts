import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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

/**
 * In development `/j/*` is answered with the audience document, as `_redirects` does for the
 * built site (see `vite.audience.config.ts`).
 */
function audienceDocument(): Plugin {
  const file = fileURLToPath(new URL('src/audience/audience.html', import.meta.url));
  return {
    name: 'slidezap-audience-dev',
    apply: 'serve',
    configureServer(server) {
      // Registered directly, so it runs before SvelteKit would answer the address.
      server.middlewares.use((request, response, next) => {
        const url = request.url ?? '';
        if (!url.startsWith('/j/')) return next();
        const html = readFileSync(file, 'utf8').replace(
          'src="/main.ts"',
          'src="/src/audience/main.ts"',
        );
        server.transformIndexHtml(url, html).then((page) => {
          response.setHeader('content-type', 'text/html; charset=utf-8');
          response.end(page);
        }, next);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const api = loadEnv(mode, '../..', 'DEV_').DEV_API || 'http://localhost:8787';
  return {
    plugins: [
      audienceDocument(),
      sveltekit({
        adapter: adapter({ fallback: '200.html' }),
        env: { dir: '../..' },
        prerender: {
          // `scripts/postbuild.mjs` writes these after the pages that link to them.
          handleHttpError: ({ path, message }) => {
            if (!/\.(md|txt)$/.test(path)) throw new Error(message);
          },
        },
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
