/** Cache Storage in memory, for the tests: enough of it for what this folder does. */
const ORIGIN = 'https://site.test';

const absolute = (input: RequestInfo | URL) =>
  new URL(input instanceof Request ? input.url : String(input), ORIGIN).href;

export class TestCache {
  readonly entries = new Map<string, Response>();

  match(input: RequestInfo | URL): Promise<Response | undefined> {
    return Promise.resolve(this.entries.get(absolute(input))?.clone());
  }

  async put(input: RequestInfo | URL, response: Response): Promise<void> {
    const body = await response.arrayBuffer();
    this.entries.set(absolute(input), new Response(body, response));
  }

  delete(input: RequestInfo | URL): Promise<boolean> {
    return Promise.resolve(this.entries.delete(absolute(input)));
  }

  keys(): Promise<Request[]> {
    return Promise.resolve([...this.entries.keys()].map((url) => new Request(url)));
  }
}

export class TestCaches {
  readonly stores = new Map<string, TestCache>();

  open(name: string): Promise<Cache> {
    let cache = this.stores.get(name);
    if (!cache) this.stores.set(name, (cache = new TestCache()));
    return Promise.resolve(cache as unknown as Cache);
  }

  keys(): Promise<string[]> {
    return Promise.resolve([...this.stores.keys()]);
  }

  delete(name: string): Promise<boolean> {
    return Promise.resolve(this.stores.delete(name));
  }

  async match(input: RequestInfo | URL): Promise<Response | undefined> {
    for (const cache of this.stores.values()) {
      const found = await cache.match(input);
      if (found) return found;
    }
    return undefined;
  }

  /** As the real one, for code that asks for a `CacheStorage`. */
  get storage(): CacheStorage {
    return this as unknown as CacheStorage;
  }
}
