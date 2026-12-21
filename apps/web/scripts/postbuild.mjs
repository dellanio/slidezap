// Writes `_headers` and `_redirects` next to the built site.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { authEmulatorOrigin, setting } from '../src/lib/config.ts';
import { buildHeaders, buildRedirects, inlineHandlers } from './headers.ts';

const build = new URL('../build/', import.meta.url);
const env = loadEnv('production', fileURLToPath(new URL('../../../', import.meta.url)), '');
const value = (name) => setting(name, env[name]);

function page(file) {
  const html = readFileSync(new URL(file, build), 'utf8');
  const handlers = inlineHandlers(html);
  if (handlers.length > 0) {
    throw new Error(`${file} has inline event handlers the policy blocks: ${handlers.join(', ')}`);
  }
  return html;
}

const headers = buildHeaders({
  html: {
    home: page('index.html'),
    privacy: page('privacidade.html'),
    terms: page('termos.html'),
    fallback: page('200.html'),
    audience: page('audience.html'),
  },
  emulatorOrigin: authEmulatorOrigin(
    value('PUBLIC_FIREBASE_PROJECT_ID'),
    value('PUBLIC_FIREBASE_AUTH_EMULATOR'),
  ),
  googleLogin: value('PUBLIC_GOOGLE_LOGIN') === 'on',
  authDomain: value('PUBLIC_FIREBASE_AUTH_DOMAIN'),
});

// Unknown addresses get the app shell, which shows its own not-found page, with status 404.
copyFileSync(new URL('200.html', build), new URL('404.html', build));
writeFileSync(new URL('_headers', build), headers);
writeFileSync(new URL('_redirects', build), buildRedirects());
console.log('Wrote build/_headers and build/_redirects');
