import { describe, expect, it } from 'vitest';
import type { Manifest } from './manifest.ts';
import { screenShell, type ShellSources } from './shell.ts';

const node = (n: number) => `.svelte-kit/generated/build/client-optimized/nodes/${n}.js`;
const file = (name: string) => `_app/immutable/${name}`;

const manifest: Manifest = {
  start: { file: file('entry/start.aa.js'), isEntry: true },
  app: {
    file: file('entry/app.bb.js'),
    isEntry: true,
    dynamicImports: [0, 1, 2, 3, 4].map(node),
  },
  [node(0)]: { file: file('n0.js'), isEntry: true, css: [file('0.css')] },
  [node(1)]: { file: file('n1.js'), isEntry: true },
  [node(2)]: { file: file('n2.js'), isEntry: true, dynamicImports: ['en'] },
  [node(3)]: { file: file('n3.js'), isEntry: true },
  [node(4)]: { file: file('panel.js'), isEntry: true },
  en: { file: file('en.js') },
};
const app = `export const dictionary = {
  "/app": [4],
  "/screen": [2],
  "/screen/[code]": [3]
};
export const hooks = {};`;
const html = `<link rel="icon" href="/favicon.svg">
<link rel="preload" href="/fonts/a.woff2" as="font">
<link href="/_app/immutable/entry/start.aa.js" rel="modulepreload">
<script>import("/_app/immutable/entry/app.bb.js")</script>`;

const sources: ShellSources = {
  manifest,
  app,
  html,
  headers: 'h',
  read: (path) => (path.endsWith('.css') ? 'a{src:url(../../../fonts/b.woff2)}' : path),
};

describe('the files of the big screen', () => {
  it('lists what its routes load, lazy chunks and fonts included, and nothing else', () => {
    expect(screenShell(sources).files).toEqual(
      [
        '/_app/immutable/0.css',
        '/_app/immutable/en.js',
        '/_app/immutable/entry/app.bb.js',
        '/_app/immutable/entry/start.aa.js',
        '/_app/immutable/n0.js',
        '/_app/immutable/n1.js',
        '/_app/immutable/n2.js',
        '/_app/immutable/n3.js',
        '/favicon.svg',
        '/fonts/a.woff2',
        '/fonts/b.woff2',
      ].sort(),
    );
    expect(screenShell(sources).marker).toBe('/_app/immutable/entry/start.aa.js');
  });

  it('gets a new version when a file, the page or the headers change', () => {
    const { version } = screenShell(sources);
    expect(screenShell(sources).version).toBe(version);
    for (const changed of [
      { html: `${html} ` },
      { headers: 'other' },
      { read: (path: string) => `${String(sources.read(path))} ` },
    ]) {
      expect(screenShell({ ...sources, ...changed }).version).not.toBe(version);
    }
  });

  it('fails the build when the page asks for a file that is not listed', () => {
    const more = `${html}<script src="/_app/immutable/other.js"></script>`;
    expect(() => screenShell({ ...sources, html: more })).toThrow('other.js');
  });
});
