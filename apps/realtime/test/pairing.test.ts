import { runInDurableObject } from 'cloudflare:test';
import { CLOSE } from '@slidezap/protocol';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { roomCookie } from '../src/lib/cookies.js';
import { randomPin } from '../src/lib/crypto.js';
import { call, errorCode } from './helpers.js';
import {
  connect,
  connectDevice,
  freshIp,
  openTestRoom,
  pairCookie,
  postJson,
  sleep,
  steadyMinute,
  upgrade,
  value,
  type TestRoom,
} from './room-helpers.js';

const attempt = (room: TestRoom, kind: 'screen' | 'remote', secret: string) =>
  postJson('/api/pair', { code: room.code, kind, secret });

const wrongPin = (pin: string) => (pin === '000000' ? '000001' : '000000');

async function outcome(response: Response): Promise<string> {
  return response.status === 204 ? 'paired' : errorCode(response);
}

describe('screen PIN', () => {
  it('[T4] is six digits, valid for 20 minutes and works once', async () => {
    const room = await openTestRoom();
    const before = Date.now();
    const { secret, expiresAt } = value(await room.stub.startPairing(room.roomId, 'screen'));

    expect(secret).toMatch(/^\d{6}$/);
    expect(expiresAt - before).toBeGreaterThanOrEqual(20 * 60_000);
    expect(expiresAt - before).toBeLessThan(20 * 60_000 + 5_000);
    expect(await outcome(await attempt(room, 'screen', secret))).toBe('paired');
    expect(await outcome(await attempt(room, 'screen', secret))).toBe('pin_expired');
  });

  it('[T4] stops working after 5 wrong tries', async () => {
    const room = await openTestRoom();
    const { secret } = value(await room.stub.startPairing(room.roomId, 'screen'));

    const answers = [];
    for (let i = 0; i < 5; i += 1) {
      answers.push(await outcome(await attempt(room, 'screen', wrongPin(secret))));
    }
    expect(answers).toEqual([
      'pin_invalid',
      'pin_invalid',
      'pin_invalid',
      'pin_invalid',
      'pin_expired',
    ]);
    expect(await outcome(await attempt(room, 'screen', secret))).toBe('pin_expired');
  });

  it('[T4] stops working after 20 minutes', async () => {
    const room = await openTestRoom();
    const { secret } = value(await room.stub.startPairing(room.roomId, 'screen'));
    await runInDurableObject(room.stub, (_room, state) => {
      state.storage.sql.exec('UPDATE pairing SET expires_at = ?', Date.now() - 1);
    });
    expect(await outcome(await attempt(room, 'screen', secret))).toBe('pin_expired');
  });

  it('keeps only hashes', async () => {
    const room = await openTestRoom();
    const { secret } = value(await room.stub.startPairing(room.roomId, 'screen'));
    const cookie = await pairCookie(room, 'remote');
    await runInDurableObject(room.stub, (_room, state) => {
      const stored = JSON.stringify([
        state.storage.sql.exec('SELECT * FROM pairing').toArray(),
        state.storage.sql.exec('SELECT * FROM tokens').toArray(),
      ]);
      expect(stored).not.toContain(secret);
      expect(stored).not.toContain(cookie.split('=')[1]);
    });
  });

  it('is drawn without favouring the low numbers', () => {
    const draws = [4_294_000_000, 4_294_967_295, 1_000_007];
    expect(randomPin(() => draws.shift() as number)).toBe('000007');
  });
});

describe('remote QR', () => {
  it('[T4] carries a 256-bit secret that works once, for 20 minutes', async () => {
    const room = await openTestRoom();
    const { secret, expiresAt } = value(await room.stub.startPairing(room.roomId, 'remote'));

    expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(expiresAt - Date.now()).toBeGreaterThan(19 * 60_000);
    expect(expiresAt - Date.now()).toBeLessThanOrEqual(20 * 60_000);
    expect(await outcome(await attempt(room, 'remote', secret))).toBe('paired');
    expect(await outcome(await attempt(room, 'remote', secret))).toBe('pin_expired');
  });

  it('cannot be burnt by wrong guesses', async () => {
    const room = await openTestRoom();
    const { secret } = value(await room.stub.startPairing(room.roomId, 'remote'));
    for (let i = 0; i < 6; i += 1) {
      expect(await outcome(await attempt(room, 'remote', 'x'.repeat(43)))).toBe('pin_invalid');
    }
    expect(await outcome(await attempt(room, 'remote', secret))).toBe('paired');
  });
});

describe('room cookie', () => {
  it('is bound to its own socket route', async () => {
    const room = await openTestRoom();
    const { secret } = value(await room.stub.startPairing(room.roomId, 'screen'));
    const response = await attempt(room, 'screen', secret);

    const cookie = response.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^sz_screen=[A-Za-z0-9_-]{43};/);
    expect(cookie).toContain(`Path=/ws/${room.code}/screen`);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Max-Age=604800');
  });

  it('is Secure everywhere but on plain http://localhost', () => {
    const make = (origin: string) => roomCookie('remote', 'ABCD', 't', origin);
    expect(make('https://slidezap.example')).toContain('; Secure');
    expect(make('https://localhost:8787')).toContain('; Secure');
    expect(make('http://127.0.0.1:8787')).toContain('; Secure');
    expect(make('http://localhost:8787')).not.toContain('Secure');
  });

  it('opens nothing without a valid token', async () => {
    const room = await openTestRoom();
    const screen = await pairCookie(room, 'screen');
    for (const [role, cookie] of [
      ['screen', undefined],
      ['screen', 'sz_screen=forged'],
      ['remote', screen],
      ['remote', screen.replace('sz_screen', 'sz_remote')],
    ] as const) {
      const socket = await connect(room.code, role, cookie ? { cookie } : {});
      expect(await socket.closed()).toBe(CLOSE.unauthorized);
      expect(socket.messages).toEqual([]);
    }
  });
});

describe('one screen and one remote at a time', () => {
  it('drops the previous one only when the new pairing completes', async () => {
    const room = await openTestRoom();
    const oldCookie = await pairCookie(room, 'screen');
    const old = await connect(room.code, 'screen', { cookie: oldCookie });
    await old.next('snapshot');

    const { secret } = value(await room.stub.startPairing(room.roomId, 'screen'));
    await old.settle();
    expect(old.closeCode).toBeNull();

    expect((await attempt(room, 'screen', secret)).status).toBe(204);
    expect(await old.closed()).toBe(CLOSE.replaced);
    const back = await connect(room.code, 'screen', { cookie: oldCookie });
    expect(await back.closed()).toBe(CLOSE.unauthorized);
  });

  it('drops the connection on revoke', async () => {
    const room = await openTestRoom();
    const remote = await connectDevice(room, 'remote');
    value(await room.stub.revoke(room.roomId, 'remote'));
    expect(await remote.closed()).toBe(CLOSE.unauthorized);
  });

  it('accepts a second window of the same screen', async () => {
    const room = await openTestRoom();
    const cookie = await pairCookie(room, 'screen');
    const remote = await connectDevice(room, 'remote');
    const one = await connect(room.code, 'screen', { cookie });
    const two = await connect(room.code, 'screen', { cookie });
    await two.next('snapshot');

    remote.send({ type: 'goto', slide: 3 });
    await one.next('delta');
    await two.next('delta');
    one.send({ type: 'nav', dir: 'next' });
    expect((await two.next('delta', 2)).patch.slide).toBe(4);
    expect(one.closeCode).toBeNull();
  });

  it('reports each device as offline, waiting or online', async () => {
    const room = await openTestRoom();
    const status = async () => value(await room.stub.liveStatus(room.roomId));
    expect(await status()).toEqual({ status: 'live', screen: 'offline', remote: 'offline' });

    await room.stub.startPairing(room.roomId, 'screen');
    expect((await status()).screen).toBe('waiting');
    const screen = await connectDevice(room, 'screen');
    expect((await status()).screen).toBe('online');
    screen.ws.close(1000);
    await sleep(100);
    expect((await status()).screen).toBe('waiting');
    value(await room.stub.revoke(room.roomId, 'screen'));
    expect((await status()).screen).toBe('offline');
  });

  it('refuses owner calls for another room id', async () => {
    const room = await openTestRoom();
    const other = crypto.randomUUID();
    const refused = { ok: false, code: 'not_found' };
    expect(await room.stub.liveStatus(other)).toEqual(refused);
    expect(await room.stub.startPairing(other, 'screen')).toEqual(refused);
    expect(await room.stub.revoke(other, 'screen')).toEqual(refused);
    expect(await room.stub.end(other)).toEqual(refused);
    expect(await room.stub.destroy(other)).toEqual(refused);
  });
});

describe('POST /api/pair', () => {
  it.each([
    ['not JSON', '{'],
    ['a missing field', JSON.stringify({ code: 'ABCD', kind: 'screen' })],
    ['another kind', JSON.stringify({ code: 'ABCD', kind: 'audience', secret: '123456' })],
  ])('refuses %s', async (_name, body) => {
    const response = await call('/api/pair', { method: 'POST', body });
    expect(await errorCode(response)).toBe('invalid_input');
  });

  it('counts unknown and malformed codes, never a real one', async () => {
    const room = await openTestRoom();
    const ip = freshIp();
    const unknown = room.code === 'ZZZZ' ? 'YYYY' : 'ZZZZ';
    const guess = (code: string) =>
      postJson('/api/pair', { code, kind: 'screen', secret: '123456' }, ip);

    await steadyMinute();
    for (let i = 0; i < 10; i += 1) {
      expect(await errorCode(await guess(unknown))).toBe('not_found');
      expect(await errorCode(await guess('0000'))).toBe('not_found');
    }
    expect(await errorCode(await guess(unknown))).toBe('rate_limited');
    expect(await errorCode(await guess(room.code))).toBe('pin_expired');
  });
});

describe('unknown codes', () => {
  const unknown = 'QQQQ';

  it('are limited per address on the HTTP fallback, while valid codes still answer', async () => {
    const room = await openTestRoom();
    const ip = freshIp();
    const state = (code: string, from = ip) =>
      call(`/api/j/${code}/state`, { headers: { 'CF-Connecting-IP': from } });

    await steadyMinute();
    for (let i = 0; i < 20; i += 1) expect((await state(unknown)).status).toBe(404);
    const limited = await state(unknown);
    expect(limited.status).toBe(429);
    expect(await errorCode(limited)).toBe('rate_limited');
    expect((await state(room.code)).status).toBe(200);
    expect((await state(room.code.toLowerCase())).status).toBe(200);
    expect((await state(unknown, freshIp())).status).toBe(404);
  });

  it('are limited per address on the WebSocket too', async () => {
    const room = await openTestRoom();
    const ip = freshIp();
    await steadyMinute();
    for (let i = 0; i < 20; i += 1) {
      const socket = await connect(i % 2 ? unknown : 'no', 'audience', { ip });
      expect(await socket.closed()).toBe(CLOSE.notFound);
    }
    const limited = await upgrade(`/ws/${unknown}/audience`, { ip });
    expect(limited.status).toBe(429);
    expect(limited.webSocket).toBeNull();
    const real = await connect(room.code, 'audience', { ip });
    expect((await real.next('snapshot')).state.code).toBe(room.code);
  });

  it('write nothing', async () => {
    const socket = await connect(unknown, 'audience', { ip: freshIp() });
    await socket.closed();
    await runInDurableObject(env.ROOM.get(env.ROOM.idFromName(unknown)), (_room, state) => {
      expect(
        state.storage.sql.exec("SELECT name FROM sqlite_master WHERE name = 'meta'").toArray(),
      ).toEqual([]);
    });
  });
});
