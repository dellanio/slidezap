import { createExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { LIMITS } from '@slidezap/protocol';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { readJson } from '../src/http/body.js';
import { json } from '../src/http/respond.js';
import { createFetch } from '../src/http/router.js';
import { errorCode, ORIGIN } from './helpers.js';

const schema = v.object({ title: v.string() });
const handle = createFetch([
  {
    method: 'POST',
    pattern: '/api/echo',
    handler: async ({ request }) => json(await readJson(request, schema)),
  },
]);

function post(body: BodyInit, headers?: HeadersInit) {
  const request = new Request(`${ORIGIN}/api/echo`, { method: 'POST', body, headers });
  return handle(request, env, createExecutionContext());
}

/** A JSON body of exactly `bytes` bytes. */
function sized(bytes: number): string {
  return JSON.stringify({ title: 'a'.repeat(bytes - '{"title":""}'.length) });
}

/** No length is known up front, so only counting the bytes can stop it. */
function streamed(text: string): ReadableStream {
  return new Blob([text]).stream();
}

describe('readJson', () => {
  it('returns the validated value', async () => {
    const response = await post('{"title":"Olá","extra":1}');
    expect(await response.json()).toEqual({ title: 'Olá' });
  });

  it('accepts a body of exactly the limit', async () => {
    expect((await post(sized(LIMITS.jsonBodyBytes))).status).toBe(200);
  });

  it.each([
    ['declared', (text: string) => post(text)],
    ['streamed', (text: string) => post(streamed(text))],
    ['understated', (text: string) => post(streamed(text), { 'content-length': '10' })],
  ])('refuses one byte over the limit (%s length)', async (_name, send) => {
    const response = await send(sized(LIMITS.jsonBodyBytes + 1));
    expect(response.status).toBe(413);
    expect(await errorCode(response)).toBe('too_large');
  });

  it('counts bytes, not characters', async () => {
    const body = JSON.stringify({ title: 'é'.repeat(LIMITS.jsonBodyBytes / 2) });
    expect((await post(body)).status).toBe(413);
  });

  it.each(['', 'not json', '{"title":1}', 'null'])('refuses %j as invalid input', async (body) => {
    const response = await post(body);
    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe('invalid_input');
  });
});
