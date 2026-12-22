import { describe, expect, it } from 'vitest';
import { createApi } from '../api/client.ts';
import { sendReport } from './report.ts';

function answering(answer: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const api = createApi({
    token: async () => 'never-sent',
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return answer();
    }) as typeof fetch,
  });
  return { api, calls };
}

const refusal = (code: string, status: number) =>
  new Response(JSON.stringify({ error: { code, message: code } }), { status });

describe('report of a room', () => {
  it('sends the reason and the text, and nothing about who sends it', async () => {
    const { api, calls } = answering(() => new Response(null, { status: 204 }));
    const body = { reason: 'phishing', details: 'Link falso' } as const;
    await expect(sendReport(api, 'K7QM', body)).resolves.toBe('sent');
    expect(calls[0]?.url).toBe('/api/j/K7QM/flag');
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.headers).toEqual({ 'content-type': 'application/json' });
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual(body);
  });

  it.each([
    ['not_found', 404, 'notFound'],
    ['gone', 410, 'gone'],
    ['rate_limited', 429, 'tooMany'],
    ['unavailable', 503, 'failed'],
    ['internal', 500, 'failed'],
  ] as const)('tells %s apart', async (code, status, outcome) => {
    const { api } = answering(() => refusal(code, status));
    await expect(sendReport(api, 'K7QM', { reason: 'other' })).resolves.toBe(outcome);
  });

  it('says when there is no network', async () => {
    const { api } = answering(() => Promise.reject(new TypeError('offline')));
    await expect(sendReport(api, 'K7QM', { reason: 'other' })).resolves.toBe('offline');
  });
});
