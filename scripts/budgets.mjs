// Checks the weight of the built site and fails when a limit is passed. Run `pnpm build` first.
// JavaScript and CSS are measured gzipped (level 9) over what a route loads before any lazy
// import; fonts are measured as served.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const KB = 1024;
const JS_LIMITS = { '/j/[code]': 50 * KB, '/remote/[code]': 70 * KB, '/screen/[code]': 70 * KB };
const CSS_LIMIT = 15 * KB;
const AUDIENCE = '/j/[code]';
const AUDIENCE_FONT_LIMIT = 60 * KB;
/** Only these routes may reach the heavy libraries, lazily or not. */
const MAY_LOAD_HEAVY = /^\/(entrar|app)(\/|$)/;
const HEAVY = /node_modules\/(firebase|@firebase|pdfjs-dist)\//;
const HEAVY_ASSET = /(firebase|pdf\.worker|pdfjs)/i;

const web = new URL('../apps/web/', import.meta.url);
const kit = new URL('.svelte-kit/', web);
const build = new URL('build/', web);

function read(url) {
  if (!existsSync(url)) {
    console.error(`Missing ${url.pathname.split('/apps/web/')[1]}: run \`pnpm build\` first.`);
    process.exit(1);
  }
  return readFileSync(url, 'utf8');
}

const manifest = JSON.parse(read(new URL('output/client/.vite/manifest.json', kit)));
const modules = JSON.parse(read(new URL('chunk-modules.json', kit)));
const app = read(new URL('generated/build/client-optimized/app.js', kit));

const keys = Object.keys(manifest);
const nodeKey = (index) => {
  const key = keys.find((k) => k.endsWith(`/client-optimized/nodes/${index}.js`));
  if (!key) throw new Error(`Node ${index} is not in the manifest`);
  return key;
};
const isNode = (key) => /\/client-optimized\/nodes\/\d+\.js$/.test(key);

// The SvelteKit start-up code: the entries and the client runtime the start entry imports at once.
// The manifest marks every node as an entry too; a route only loads its own.
const entries = keys.filter((k) => manifest[k].isEntry && !isNode(k));
const startUp = [
  ...entries,
  ...entries.flatMap((k) => manifest[k].dynamicImports ?? []).filter((k) => !isNode(k)),
];

/** The route table of the client: `"/j/[code]": [page, [layouts]]`. */
const table = app.slice(app.indexOf('export const dictionary'), app.indexOf('export const hooks'));
const routes = [...table.matchAll(/"([^"]+)":\s*\[\s*~?(\d+)(?:\s*,\s*\[([\d,\s]*)\])?/g)].map(
  ([, id, page, layouts = '']) => ({
    // Layout groups such as `(site)` are not part of the address.
    path: id.replace(/\/\([^)]*\)/g, '') || '/',
    nodes: [0, ...layouts.split(',').filter(Boolean).map(Number), Number(page)],
  }),
);
for (const path of Object.keys(JS_LIMITS)) {
  if (!routes.some((route) => route.path === path)) throw new Error(`Route ${path} not found`);
}

function reach(roots, lazy) {
  const seen = new Set();
  const queue = [...roots];
  while (queue.length > 0) {
    const key = queue.pop();
    if (seen.has(key)) continue;
    const chunk = manifest[key];
    if (!chunk) throw new Error(`Chunk ${key} is not in the manifest`);
    seen.add(key);
    queue.push(...(chunk.imports ?? []));
    // The app entry imports every node lazily: only the nodes of the route count.
    if (lazy) queue.push(...(chunk.dynamicImports ?? []).filter((k) => !isNode(k)));
  }
  return [...seen].map((key) => manifest[key]);
}

const output = (file) => new URL(`output/client/${file}`, kit);
const gzip = (files) =>
  files.reduce((sum, file) => sum + gzipSync(readFileSync(output(file)), { level: 9 }).length, 0);
const unique = (values) => [...new Set(values)];

const rows = [];
function check(what, size, limit) {
  rows.push({ what, size, limit, ok: size <= limit });
}

const leaks = [];
for (const route of routes) {
  const roots = [...startUp, ...route.nodes.map(nodeKey)];
  const chunks = reach(roots, false);
  const js = unique(chunks.map((c) => c.file).filter((f) => f.endsWith('.js')));
  const css = unique(chunks.flatMap((c) => c.css ?? []));

  if (JS_LIMITS[route.path]) check(`JS ${route.path}`, gzip(js), JS_LIMITS[route.path]);
  check(`CSS ${route.path}`, gzip(css), CSS_LIMIT);

  if (route.path === AUDIENCE) {
    const fonts = unique(
      css.flatMap((file) =>
        [...readFileSync(output(file), 'utf8').matchAll(/url\(["']?([^"')]+\.woff2?)/g)].map(
          ([, url]) => url.slice(url.lastIndexOf('/') + 1),
        ),
      ),
    );
    if (fonts.length === 0) throw new Error('No font found in the audience CSS');
    const size = fonts.reduce(
      (sum, name) => sum + statSync(new URL(`fonts/${name}`, build)).size,
      0,
    );
    check(`Fonts ${route.path} (${fonts.length} files)`, size, AUDIENCE_FONT_LIMIT);
  }

  if (MAY_LOAD_HEAVY.test(route.path)) continue;
  // Node 1 is the error page, which any route can end up loading.
  for (const chunk of reach([...roots, nodeKey(1)], true)) {
    const heavy =
      (modules[chunk.file] ?? []).find((id) => HEAVY.test(id)) ??
      (chunk.assets ?? []).find((asset) => HEAVY_ASSET.test(asset));
    if (heavy)
      leaks.push(`${route.path}: ${chunk.file} carries ${heavy.replace(/^.*node_modules\//, '')}`);
  }
}

const kb = (bytes) => `${(bytes / KB).toFixed(1)} KB`;
const width = Math.max(...rows.map((row) => row.what.length));
for (const row of rows) {
  console.log(
    `${row.ok ? 'ok  ' : 'OVER'}  ${row.what.padEnd(width)}  ${kb(row.size).padStart(8)}  / ${kb(row.limit)}`,
  );
}
if (leaks.length > 0) {
  console.log('\nFirebase or pdf.js reachable outside /entrar and /app:');
  for (const leak of unique(leaks)) console.log(`  ${leak}`);
} else {
  console.log('\nok    no Firebase or pdf.js outside /entrar and /app');
}

process.exit(rows.every((row) => row.ok) && leaks.length === 0 ? 0 : 1);
