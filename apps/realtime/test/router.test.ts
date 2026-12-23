import { createExecutionContext } from 'cloudflare:test';
import { env, exports } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFetch, matchPattern } from '../src/http/router.js';
import { HttpError } from '../src/http/respond.js';
import { call, errorCode, ORIGIN, productionEnv } from './helpers.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/config', () => {
  it('answers the defaults', async () => {
    const response = await exports.default.fetch(`${ORIGIN}/api/config`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      signupMode: 'invite',
      signupCheck: null,
      roomsOpen: true,
      uploadsOpen: true,
    });
  });
});

describe('unknown routes', () => {
  it.each([
    ['GET', '/api/nope'],
    ['GET', '/api/config/'],
    ['GET', '/api/config/extra'],
    ['POST', '/api/config'],
    ['DELETE', '/api/config'],
    ['HEAD', '/api/config'],
    ['GET', '/ws/ABCD/audience'],
    ['GET', '/img/deck/hash'],
  ])('%s %s is a JSON 404', async (method, path) => {
    const response = await call(path, { method });
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toContain('application/json');
    if (method !== 'HEAD') expect(await errorCode(response)).toBe('not_found');
  });
});

describe('security headers', () => {
  it.each(['/api/config', '/api/nope', '/img/deck/hash'])('are sent on %s', async (path) => {
    const { headers } = await call(path);
    expect(headers.get('strict-transport-security')).toContain('max-age=31536000');
    expect(headers.get('x-content-type-options')).toBe('nosniff');
    expect(headers.get('permissions-policy')).toBe('camera=(), microphone=(), geolocation=()');
    expect(headers.get('content-security-policy')).toBe("frame-ancestors 'none'");
    expect(headers.get('cache-control')).toBe(path.startsWith('/api/') ? 'no-store' : null);
  });

  it.each(['http://localhost:8787', 'http://127.0.0.1:8787'])('skip HSTS on %s', async (origin) => {
    const response = await call(`${origin}/api/config`);
    expect(response.headers.get('strict-transport-security')).toBeNull();
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });
});

describe('/__/auth proxy', () => {
  it('does not exist for a demo project', async () => {
    const upstream = vi.spyOn(globalThis, 'fetch');
    const response = await call('/__/auth/handler');
    expect(response.status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('forwards to the Firebase domain of the project and leaves framing alone', async () => {
    const upstream = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response('helper', { status: 302, headers: { location: '/__/auth/next' } }),
      );
    const response = await call(
      '/__/auth/handler?apiKey=k',
      { method: 'POST', body: 'a=1' },
      productionEnv(),
    );

    const [request, init] = upstream.mock.calls[0] as [Request, RequestInit];
    expect(request.url).toBe('https://slidezap.firebaseapp.com/__/auth/handler?apiKey=k');
    expect(request.method).toBe('POST');
    expect(await request.text()).toBe('a=1');
    expect(init.redirect).toBe('manual');
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/__/auth/next');
    expect(response.headers.get('content-security-policy')).toBeNull();
    expect(await response.text()).toBe('helper');
  });

  it('answers 503 when the upstream is unreachable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const response = await call('/__/auth/handler', {}, productionEnv());
    expect(response.status).toBe(503);
    expect(await errorCode(response)).toBe('unavailable');
  });
});

describe('errors and logs', () => {
  const handle = createFetch([
    {
      method: 'GET',
      pattern: '/api/rooms/:id',
      handler: ({ log, params }) => {
        log.roomId = params.id ?? '';
        throw new Error('secret-detail');
      },
    },
    {
      method: 'GET',
      pattern: '/api/gone',
      handler: () => {
        throw new HttpError('gone');
      },
    },
  ]);
  const run = (path: string) =>
    handle(new Request(`${ORIGIN}${path}`), env, createExecutionContext());

  it('turns an unexpected error into a 500 without detail', async () => {
    const response = await run('/api/rooms/r1');
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(text).toBe('{"error":{"code":"internal","message":"internal"}}');
  });

  it('turns an HttpError into its status and code', async () => {
    const response = await run('/api/gone');
    expect(response.status).toBe(410);
    expect(await errorCode(response)).toBe('gone');
  });

  it('logs the pattern, status, duration and room id only', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await run('/api/rooms/r1?token=secret-token');
    expect(log).toHaveBeenCalledExactlyOnceWith({
      route: '/api/rooms/:id',
      status: 500,
      ms: expect.any(Number),
      roomId: 'r1',
    });
  });
});

describe('matchPattern', () => {
  it('reads named segments and the open tail', () => {
    expect(matchPattern('/api/rooms/:id/end', '/api/rooms/r1/end')).toEqual({ id: 'r1' });
    expect(matchPattern('/__/auth/*', '/__/auth/a/b')).toEqual({});
    expect(matchPattern('/__/auth/*', '/__/auth')).toBeNull();
    expect(matchPattern('/api/rooms/:id', '/api/rooms/')).toBeNull();
  });
});
