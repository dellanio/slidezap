/**
 * What the service worker of the big screen stores: the page `/screen` and every file its two
 * routes can load, read from the build.
 */
import { createHash } from 'node:crypto';
import type { Shell } from '../src/lib/offline/sw/shell.ts';
import { clientGraph, readRoutes, type Manifest } from './manifest.ts';

const ROUTES = ['/screen', '/screen/[code]'];
/** Node 1 is the error page, which any route can end up loading. */
const ERROR_NODE = 1;

export interface ShellSources {
  manifest: Manifest;
  /** The generated client app, which holds the route table. */
  app: string;
  /** The HTML that answers `/screen`. */
  html: string;
  /** A file of the built site, by its path. */
  read(path: string): Uint8Array | string;
  /** The headers stored with the files: a change in them is a new version too. */
  headers: string;
}

export function screenShell({ manifest, app, html, read, headers }: ShellSources): Shell {
  const { nodeKey, startUp, reach } = clientGraph(manifest);
  const routes = readRoutes(app);
  const nodes = ROUTES.flatMap((path) => {
    const route = routes.find((each) => each.path === path);
    if (!route) throw new Error(`Route ${path} not found`);
    return route.nodes;
  });
  const chunks = reach([...startUp, ...[...nodes, ERROR_NODE].map(nodeKey)], true);

  const files = new Set<string>();
  for (const chunk of chunks) {
    for (const file of [chunk.file, ...(chunk.css ?? []), ...(chunk.assets ?? [])]) {
      files.add(`/${file}`);
    }
  }
  // Fonts and the icon live outside the build graph: the styles and the page name them.
  for (const file of [...files].filter((path) => path.endsWith('.css'))) {
    for (const [, url = ''] of String(read(file)).matchAll(/url\(["']?([^"')]+\.woff2?)/g)) {
      files.add(new URL(url, `http://site${file}`).pathname);
    }
  }
  for (const [, path = ''] of html.matchAll(/href="(\/(?!_app\/)[^"]+\.(?:woff2?|svg))"/g)) {
    files.add(path);
  }

  const named = [...html.matchAll(/["'](\/_app\/immutable\/[^"']+)["']/g)].map(([, path]) => path);
  const missing = named.filter((path) => path && !files.has(path));
  if (missing.length > 0) throw new Error(`Not in the screen shell: ${missing.join(', ')}`);
  const marker = named.find((path) => path?.includes('/entry/start.'));
  if (!marker) throw new Error('The page names no start entry');

  const list = [...files].sort();
  const hash = createHash('sha256').update(html).update(headers);
  for (const path of list) hash.update(path).update(read(path));
  return { version: hash.digest('hex').slice(0, 16), files: list, marker };
}
