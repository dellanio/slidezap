// Writes `_headers`, `_redirects`, the files for crawlers and the service worker of the big screen
// next to the built site.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build as bundle, loadEnv } from 'vite';
import { analyticsId, authEmulatorOrigin, setting } from '../src/lib/config.ts';
import { discoveryFiles, INDEXED } from './discovery.ts';
import {
  buildHeaders,
  buildRedirects,
  inlineHandlers,
  notFoundPage,
  withVisits,
} from './headers.ts';
import { screenShell } from './shell.ts';

const build = new URL('../build/', import.meta.url);
const env = loadEnv('production', fileURLToPath(new URL('../../../', import.meta.url)), '');
const value = (name) => setting(name, env[name]);
const visits = analyticsId(value('PUBLIC_ANALYTICS_ID'));

function page(file) {
  const html = readFileSync(new URL(file, build), 'utf8');
  const handlers = inlineHandlers(html);
  if (handlers.length > 0) {
    throw new Error(`${file} has inline event handlers the policy blocks: ${handlers.join(', ')}`);
  }
  return html;
}

const fileOf = (path) => (path === '/' ? 'index.html' : `.${path}.html`);

const options = {
  html: {
    pages: Object.fromEntries(INDEXED.map(({ path }) => [path, page(fileOf(path))])),
    fallback: page('200.html'),
    audience: page('audience.html'),
  },
  emulatorOrigin: authEmulatorOrigin(
    value('PUBLIC_FIREBASE_PROJECT_ID'),
    value('PUBLIC_FIREBASE_AUTH_EMULATOR'),
  ),
  googleLogin: value('PUBLIC_GOOGLE_LOGIN') === 'on',
  authDomain: value('PUBLIC_FIREBASE_AUTH_DOMAIN'),
  origin: value('APP_ORIGIN'),
  countsVisits: visits !== null,
};
const headers = buildHeaders(options);

// Unknown addresses get the app shell, which shows its own not-found page, with status 404.
writeFileSync(new URL('404.html', build), notFoundPage(page('200.html'), options));
writeFileSync(new URL('_headers', build), headers);
writeFileSync(new URL('_redirects', build), buildRedirects());
console.log('Wrote build/_headers and build/_redirects');

const files = discoveryFiles({
  origin: options.origin,
  contact: value('CONTACT_EMAIL'),
  countsVisits: visits !== null,
  now: new Date(),
});
mkdirSync(new URL('.well-known/', build), { recursive: true });
for (const [path, text] of files) writeFileSync(new URL(`.${path}`, build), text);
console.log(`Wrote ${[...files.keys()].join(', ')}`);

const kit = new URL('../.svelte-kit/', import.meta.url);
const shell = screenShell({
  manifest: JSON.parse(readFileSync(new URL('output/client/.vite/manifest.json', kit), 'utf8')),
  app: readFileSync(new URL('generated/build/client-optimized/app.js', kit), 'utf8'),
  html: page('200.html'),
  read: (path) => readFileSync(new URL(`.${path}`, build)),
  headers,
});
/** One script in one file, at the root of the site. */
const script = (source, fileName, define) =>
  bundle({
    configFile: false,
    envDir: false,
    publicDir: false,
    logLevel: 'warn',
    define,
    build: {
      outDir: fileURLToPath(build),
      emptyOutDir: false,
      lib: {
        entry: fileURLToPath(new URL(`../src/lib/${source}`, import.meta.url)),
        formats: ['iife'],
        name: 'slidezap',
        fileName: () => fileName,
      },
    },
  });
await script('offline/sw/main.ts', 'screen-sw.js', { __SCREEN_SHELL__: JSON.stringify(shell) });
console.log(`Wrote build/screen-sw.js (${shell.files.length} files, ${shell.version})`);

if (visits) {
  for (const { path } of INDEXED) {
    writeFileSync(new URL(fileOf(path), build), withVisits(options.html.pages[path]));
  }
  await script('visits/main.ts', 'visits.js', { __ANALYTICS_ID__: JSON.stringify(visits) });
  console.log('Wrote build/visits.js');
}
