import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runDailyCleanup } from '../src/cron.js';
import {
  api,
  breakFirestore,
  invite,
  newUser,
  openApiRoom,
  readyDeck,
  sendImage,
} from './account-helpers.js';
import { call } from './helpers.js';
import { connect, freshIp, join, pid, postJson } from './room-helpers.js';

afterEach(() => {
  vi.restoreAllMocks();
});

const METHODS = ['log', 'info', 'warn', 'error', 'debug'] as const;

describe('logs', () => {
  it('carry no address, account, code, PIN, token or participant through the main flows', async () => {
    const lines: unknown[][] = [];
    for (const method of METHODS) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void lines.push(args));
    }
    const secrets: string[] = [];

    const user = await newUser({ name: 'Ada Lovelace' });
    const deck = await readyDeck(user);
    await api(user, 'PATCH', `/api/decks/${deck.id}`, {
      rev: deck.rev,
      links: [{ id: 'l1', slide: 1, label: 'Docs', url: 'https://example.com/p', active: true }],
      notes: { '1': 'PRIVATE-NOTE' },
    });
    const room = await openApiRoom(user, deck.id);
    const ip = freshIp();
    secrets.push(user.email, user.uid, user.token, room.code, pid(1), pid(2), ip);
    secrets.push('PRIVATE-NOTE', 'Ada Lovelace', 'https://example.com/p', 'FLAG-DETAILS');

    const pairing = async (kind: 'screen' | 'remote') => {
      const response = await api(user, 'POST', `/api/rooms/${room.id}/pair`, { kind });
      const body = await response.json<{ pin?: string; url?: string }>();
      const secret = body.pin ?? (body.url?.split('#')[1] as string);
      secrets.push(secret);
      await postJson('/api/pair', { code: room.code, kind, secret: 'wrong-secret' }, ip);
      const paired = await postJson('/api/pair', { code: room.code, kind, secret }, ip);
      const cookie = (paired.headers.get('set-cookie') ?? '').split(';')[0] as string;
      secrets.push(cookie.split('=')[1] as string);
      return connect(room.code, kind, { cookie, ip });
    };
    await pairing('screen');
    const remote = await pairing('remote');

    const phone = await join(room.code, 1);
    remote.send({ type: 'poll', open: true });
    await remote.settle();
    phone.send({ type: 'vote', choice: 'up' });
    phone.send({ type: 'react', kind: 'clap' });
    phone.send({ type: 'clickLink', linkId: 'l1' });
    await phone.settle();
    await call(`/api/j/${room.code}/state?pid=${pid(2)}`, {
      headers: { 'CF-Connecting-IP': ip },
    });
    await postJson(`/api/j/${room.code}/vote`, { pid: pid(2), choice: 'down' }, ip);
    await postJson(`/api/j/${room.code}/flag`, { reason: 'other', details: 'FLAG-DETAILS' }, ip);
    // Failures log too.
    await call(`/api/j/ZZZZ/state?pid=${pid(1)}`);
    await api(null, 'GET', '/api/decks', undefined, { Authorization: `Bearer ${user.token}x` });
    await sendImage(user, 'no-such-deck', 1, 1280);
    await invite('someone-else@example.com');
    const down = breakFirestore();
    await api(user, 'GET', '/api/decks');
    await runDailyCleanup(env);
    down.mockRestore();
    await call('/api/admin/takedown', {
      method: 'POST',
      headers: { Authorization: 'Bearer owner' },
      body: JSON.stringify({ roomId: room.id }),
    });
    await runDailyCleanup(env);
    await api(user, 'DELETE', '/api/me', { confirm: 'EXCLUIR' });

    const text = JSON.stringify(lines);
    expect(lines.length).toBeGreaterThan(20);
    expect(text).toContain('/api/j/:code/flag');
    expect(text).toContain('"route":"cron"');
    for (const secret of secrets) {
      expect(secret.length).toBeGreaterThan(3);
      expect(text).not.toContain(secret);
    }
    expect(text).not.toContain('someone-else@example.com');
  });
});
