/**
 * The audience page (`/j/:code`) as a document of its own: Svelte mounted by hand, without the
 * SvelteKit client, which alone would take most of its budget. Runs after the main build and
 * writes `audience.html` and `/_audience/*` into the same `build/`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { withCard } from './scripts/card.ts';
import { setting } from './src/lib/config.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Records what each chunk holds and loads, for `scripts/budgets.mjs`. */
function chunkReport(): Plugin {
  return {
    name: 'slidezap-audience-chunks',
    writeBundle(_options, bundle) {
      const chunks = Object.values(bundle).map((output) =>
        output.type === 'chunk'
          ? {
              file: output.fileName,
              isEntry: output.isEntry,
              imports: output.imports,
              css: [...(output.viteMetadata?.importedCss ?? [])],
              modules: output.moduleIds,
            }
          : { file: output.fileName, isEntry: false, imports: [], css: [], modules: [] },
      );
      mkdirSync(here('.svelte-kit'), { recursive: true });
      writeFileSync(here('.svelte-kit/audience-chunks.json'), JSON.stringify(chunks));
    },
  };
}

/** Writes what apps show for the link of a room into the page. */
function card(): Plugin {
  const env = loadEnv('production', here('../..'), '');
  return {
    name: 'slidezap-audience-card',
    transformIndexHtml: (html) => withCard(html, setting('APP_ORIGIN', env['APP_ORIGIN'])),
  };
}

export default defineConfig({
  root: here('src/audience'),
  // Only so that the font addresses resolve; the main build already copies these files.
  publicDir: here('static'),
  plugins: [
    svelte({
      configFile: false,
      // Without this a component that uses no rune pulls Svelte's legacy mode into the bundle.
      compilerOptions: {
        runes: ({ filename }) => (filename.includes('node_modules') ? undefined : true),
      },
    }),
    chunkReport(),
    card(),
  ],
  build: {
    outDir: here('build'),
    emptyOutDir: false,
    copyPublicDir: false,
    assetsDir: '_audience',
    modulePreload: { polyfill: false },
    rolldownOptions: { input: here('src/audience/audience.html') },
  },
});
