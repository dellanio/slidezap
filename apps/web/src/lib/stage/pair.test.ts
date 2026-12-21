import { describe, expect, it } from 'vitest';
import { pair } from './pair.ts';

const request = { code: 'K7QM', kind: 'screen', secret: '482917' } as const;

function answering(response: Response) {
  const calls: [unknown, RequestInit | undefined][] = [];
  const send: typeof fetch = async (input, init) => {
    calls.push([input, init]);
    return response;
  };
  return { send, calls };
}

describe('pairing', () => {
  it('posts the secret and accepts 204', async () => {
    const { send, calls } = answering(new Response(null, { status: 204 }));
    expect(await pair(request, send)).toEqual({ ok: true });
    expect(calls[0]?.[0]).toBe('/api/pair');
    expect(JSON.parse(String(calls[0]?.[1]?.body))).toEqual(request);
  });

  it.each(['pin_invalid', 'pin_expired', 'not_found', 'gone', 'rate_limited'])(
    'passes %s on',
    async (code) => {
      const body = JSON.stringify({ error: { code, message: 'x' } });
      const { send } = answering(new Response(body, { status: 400 }));
      expect(await pair(request, send)).toEqual({ ok: false, error: code });
    },
  );

  it('copes with an answer that is not ours and with no network', async () => {
    const { send } = answering(new Response('<html>', { status: 502 }));
    expect(await pair(request, send)).toEqual({ ok: false, error: 'internal' });
    const down: typeof fetch = async () => {
      throw new TypeError('offline');
    };
    expect(await pair(request, down)).toEqual({ ok: false, error: 'network' });
  });
});
