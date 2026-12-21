import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function fresh() {
  vi.resetModules();
  return (await import('./pid.ts')).participantId;
}

describe('participant id', () => {
  it('makes 128 random bits in hex, one per room, and keeps them', async () => {
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
    const first = (await fresh())('K7QM');
    expect(first).toMatch(/^[0-9a-f]{32}$/);
    const reloaded = await fresh();
    expect(reloaded('K7QM')).toBe(first);
    expect(reloaded('ABCD')).not.toBe(first);
  });

  it('still works when storage is blocked', async () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    const participantId = await fresh();
    expect(participantId('K7QM')).toMatch(/^[0-9a-f]{32}$/);
    expect(participantId('K7QM')).toBe(participantId('K7QM'));
  });
});
