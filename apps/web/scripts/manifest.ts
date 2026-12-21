/**
 * Reads the client manifest of the build: which chunks each route needs. Used to weigh the
 * routes (`scripts/budgets.mjs` at the root) and to list what the big screen stores for a
 * reload without network.
 */
export interface Chunk {
  file: string;
  isEntry?: boolean;
  imports?: string[];
  dynamicImports?: string[];
  css?: string[];
  assets?: string[];
}

export type Manifest = Record<string, Chunk>;

export interface Route {
  path: string;
  /** The root layout, the other layouts and the page. */
  nodes: number[];
}

/** The route table of the client: `"/j/[code]": [page, [layouts]]`. */
export function readRoutes(app: string): Route[] {
  const table = app.slice(
    app.indexOf('export const dictionary'),
    app.indexOf('export const hooks'),
  );
  return [...table.matchAll(/"([^"]+)":\s*\[\s*~?(\d+)(?:\s*,\s*\[([\d,\s]*)\])?/g)].map(
    ([, id = '', page = '', layouts = '']) => ({
      // Layout groups such as `(site)` are not part of the address.
      path: id.replace(/\/\([^)]*\)/g, '') || '/',
      nodes: [0, ...layouts.split(',').filter(Boolean).map(Number), Number(page)],
    }),
  );
}

const isNode = (key: string) => /\/client-optimized\/nodes\/\d+\.js$/.test(key);

export function clientGraph(manifest: Manifest) {
  const keys = Object.keys(manifest);

  function nodeKey(index: number): string {
    const key = keys.find((k) => k.endsWith(`/client-optimized/nodes/${index}.js`));
    if (!key) throw new Error(`Node ${index} is not in the manifest`);
    return key;
  }

  // The SvelteKit start-up code: the entries and the client runtime the start entry imports at
  // once. The manifest marks every node as an entry too; a route only loads its own.
  const entries = keys.filter((k) => manifest[k]?.isEntry && !isNode(k));
  const startUp = [
    ...entries,
    ...entries.flatMap((k) => manifest[k]?.dynamicImports ?? []).filter((k) => !isNode(k)),
  ];

  /** The chunks reached from `roots`; with `lazy`, through dynamic imports too. */
  function reach(roots: readonly string[], lazy: boolean): Chunk[] {
    const seen = new Map<string, Chunk>();
    const queue = [...roots];
    for (let key = queue.pop(); key !== undefined; key = queue.pop()) {
      if (seen.has(key)) continue;
      const chunk = manifest[key];
      if (!chunk) throw new Error(`Chunk ${key} is not in the manifest`);
      seen.set(key, chunk);
      queue.push(...(chunk.imports ?? []));
      // The app entry imports every node lazily: only the nodes of the route count.
      if (lazy) queue.push(...(chunk.dynamicImports ?? []).filter((k) => !isNode(k)));
    }
    return [...seen.values()];
  }

  return { nodeKey, startUp, reach };
}
