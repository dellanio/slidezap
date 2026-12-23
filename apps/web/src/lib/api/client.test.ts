import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApi } from './client.ts';

function setup(answer: () => Response | Promise<Response>, token: string | null = 'T') {
  const calls: { url: string; init: RequestInit }[] = [];
  const unauthenticated = vi.fn();
  let tokens = 0;
  const api = createApi({
    token: async () => {
      tokens++;
      return token;
    },
    unauthenticated,
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return answer();
    }) as typeof fetch,
  });
  return { api, calls, unauthenticated, tokens: () => tokens };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const headers = (init: RequestInit) => init.headers as Record<string, string>;

describe('API client', () => {
  it('sends a fresh token with every call, and JSON bodies', async () => {
    const { api, calls, tokens } = setup(() => json({ deck: {} }));
    await api.createDeck({ title: 'A', slideCount: 2 });
    await api.getDeck('d/1');
    expect(tokens()).toBe(2);
    expect(calls[0]?.url).toBe('/api/decks');
    expect(calls[0]?.init.method).toBe('POST');
    expect(headers(calls[0]!.init)).toEqual({
      authorization: 'Bearer T',
      'content-type': 'application/json',
    });
    expect(calls[0]?.init.body).toBe('{"title":"A","slideCount":2}');
    expect(calls[1]?.url).toBe('/api/decks/d%2F1');
  });

  it('resets the numbers of a room', async () => {
    const { api, calls } = setup(() => new Response(null, { status: 204 }));
    await expect(api.resetMetrics('r/1')).resolves.toBeUndefined();
    expect(calls[0]?.url).toBe('/api/rooms/r%2F1/reset-metrics');
    expect(calls[0]?.init.method).toBe('POST');
  });

  it('asks for the public configuration without a token', async () => {
    const { api, calls, tokens } = setup(() => json({ signupMode: 'open' }));
    await api.config();
    expect(tokens()).toBe(0);
    expect(headers(calls[0]!.init)).toEqual({});
  });

  it('opens the account with what the sign-up check gave', async () => {
    const { api, calls } = setup(() => json({ status: 'active' }));
    await expect(api.join('a-token')).resolves.toMatchObject({ status: 'active' });
    expect(calls[0]?.url).toBe('/api/me');
    expect(calls[0]?.init).toMatchObject({ method: 'POST', body: '{"token":"a-token"}' });
  });

  it('uploads an image with its hash', async () => {
    const { api, calls } = setup(() => json({ hash: 'h', bytes: 1 }));
    const blob = new Blob(['x']);
    await api.putImage('d1', { n: 3, size: 1280, blob, sha256: 'abc' });
    expect(calls[0]?.url).toBe('/api/decks/d1/slides/3/1280');
    expect(calls[0]?.init.body).toBe(blob);
    expect(headers(calls[0]!.init)).toMatchObject({
      'content-type': 'image/webp',
      'x-content-sha256': 'abc',
    });
  });

  it('turns an error answer into its code', async () => {
    const { api, unauthenticated } = setup(() =>
      json({ error: { code: 'deck_limit', message: 'x' } }, 409),
    );
    await expect(api.listDecks()).rejects.toMatchObject({ code: 'deck_limit', status: 409 });
    expect(unauthenticated).not.toHaveBeenCalled();
  });

  it('reports a session the server no longer takes', async () => {
    const { api, unauthenticated } = setup(() => json({ error: { code: 'unauthenticated' } }, 401));
    await expect(api.me()).rejects.toBeInstanceOf(ApiError);
    expect(unauthenticated).toHaveBeenCalledOnce();
  });

  it('reports an account that is being deleted', async () => {
    const accountDeleting = vi.fn();
    const api = createApi({
      token: async () => 'T',
      accountDeleting,
      fetch: (async () => json({ error: { code: 'account_deleting' } }, 410)) as typeof fetch,
    });
    await expect(api.listDecks()).rejects.toMatchObject({ code: 'account_deleting' });
    expect(accountDeleting).toHaveBeenCalledOnce();
  });

  it('copes with answers that are not ours', async () => {
    const page = setup(() => new Response('<html>', { status: 502 }));
    await expect(page.api.me()).rejects.toMatchObject({ code: 'unavailable' });
    const odd = setup(() => json({ error: { code: 'toString' } }, 400));
    await expect(odd.api.me()).rejects.toMatchObject({ code: 'internal' });
    const offline = setup(() => Promise.reject(new TypeError('offline')));
    await expect(offline.api.me()).rejects.toMatchObject({ code: 'unavailable', status: 0 });
  });

  it('answers nothing for 204', async () => {
    const { api } = setup(() => new Response(null, { status: 204 }));
    await expect(api.deleteDeck('d1')).resolves.toBeUndefined();
  });
});
