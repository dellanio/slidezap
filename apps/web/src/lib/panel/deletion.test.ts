import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApi } from '../api/client.ts';
import {
  clearPanelStorage,
  deletionPending,
  eraseData,
  markDeletion,
  MAX_CALLS,
  MAX_FAILURES,
  needsRecentSignIn,
  removeSignIn,
  Unfinished,
} from './deletion.ts';

/** An API that answers each call with the next item; an error is thrown. */
function server(...answers: (boolean | ApiError)[]) {
  let calls = 0;
  return {
    calls: () => calls,
    deleteAccount: async () => {
      const answer = answers[Math.min(calls++, answers.length - 1)]!;
      if (answer instanceof ApiError) throw answer;
      return { done: answer };
    },
  };
}

const wait = async () => {};
const offline = new ApiError('unavailable', 0);

function memory() {
  const kept = new Map<string, string>();
  return {
    kept,
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
    clear: () => kept.clear(),
  };
}

describe('deleting an account', () => {
  it('asks again while there is something left, and tells how far it is', async () => {
    const api = server(false, false, true);
    const seen: number[] = [];
    await eraseData(api, { onAnswer: (calls) => seen.push(calls), wait });
    expect(api.calls()).toBe(3);
    expect(seen).toEqual([1, 2, 3]);
  });

  it('tries again after a passing failure, waiting a little longer each time', async () => {
    const api = server(offline, new ApiError('rate_limited', 429), true);
    const waits: number[] = [];
    await eraseData(api, { wait: async (ms) => void waits.push(ms) });
    expect(api.calls()).toBe(3);
    expect(waits).toEqual([2000, 4000]);
  });

  it('gives up after failures in a row, and counts them anew after a success', async () => {
    const stuck = server(offline);
    await expect(eraseData(stuck, { wait })).rejects.toBe(offline);
    expect(stuck.calls()).toBe(MAX_FAILURES);

    const flaky = server(offline, offline, false, offline, offline, true);
    await eraseData(flaky, { wait });
    expect(flaky.calls()).toBe(6);
  });

  it('does not repeat what another try cannot fix', async () => {
    const api = server(new ApiError('unauthenticated', 401), true);
    await expect(eraseData(api, { wait })).rejects.toMatchObject({ code: 'unauthenticated' });
    expect(api.calls()).toBe(1);
  });

  it('stops asking at some point', async () => {
    const api = server(false);
    await expect(eraseData(api, { wait })).rejects.toBeInstanceOf(Unfinished);
    expect(api.calls()).toBe(MAX_CALLS);
  });

  it('sends the word of the contract', async () => {
    const send = vi.fn(async (_path: string, _init: RequestInit) => new Response('{"done":true}'));
    const api = createApi({ token: async () => 'T', fetch: send as unknown as typeof fetch });
    await eraseData(api);
    expect(send.mock.calls[0]?.[0]).toBe('/api/me');
    expect(send.mock.calls[0]?.[1]).toMatchObject({
      method: 'DELETE',
      body: '{"confirm":"EXCLUIR"}',
    });
  });

  it('asks for a new sign-in before starting once the last one is not fresh', () => {
    const now = 1_000_000_000;
    expect(needsRecentSignIn(now - 60_000, now)).toBe(false);
    expect(needsRecentSignIn(now - 4 * 60_000, now)).toBe(false);
    expect(needsRecentSignIn(now - 4 * 60_000 - 1, now)).toBe(true);
  });

  it('knows when Firebase wants a new proof to remove the sign-in', async () => {
    await expect(removeSignIn(async () => {})).resolves.toBe('removed');
    const recent = Object.assign(new Error(), { code: 'auth/requires-recent-login' });
    await expect(removeSignIn(() => Promise.reject(recent))).resolves.toBe('signInAgain');
    const other = Object.assign(new Error(), { code: 'auth/network-request-failed' });
    await expect(removeSignIn(() => Promise.reject(other))).rejects.toBe(other);
  });

  it('marks the deletion of one account, and clears what the panel kept', () => {
    const local = memory();
    const session = memory();
    markDeletion('a', () => local);
    expect(deletionPending('a', () => local)).toBe(true);
    expect(deletionPending('b', () => local)).toBe(false);

    local.setItem('slidezap.uploads', '[]');
    local.setItem('slidezap.locale', 'en');
    session.setItem('slidezap.pair.x.screen', '{}');
    clearPanelStorage(
      () => local,
      () => session,
    );
    expect([...local.kept.keys()]).toEqual(['slidezap.locale']);
    expect(session.kept.size).toBe(0);
  });

  it('carries on without storage', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    expect(() => markDeletion('a', blocked)).not.toThrow();
    expect(deletionPending('a', blocked)).toBe(false);
    expect(() => clearPanelStorage(blocked, blocked)).not.toThrow();
  });
});
