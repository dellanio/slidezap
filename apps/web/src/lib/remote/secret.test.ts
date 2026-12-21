import { describe, expect, it } from 'vitest';
import { takeSecret } from './secret.ts';

function fakeHistory() {
  const urls: string[] = [];
  return {
    urls,
    state: { kept: true },
    replaceState: (_state: unknown, _unused: string, url?: string | URL | null) => {
      urls.push(String(url));
    },
  };
}

describe('pairing secret', () => {
  it('reads it and erases it from the address', () => {
    const history = fakeHistory();
    const at = { pathname: '/remote/K7QM', search: '', hash: '#abc_DEF-123' };
    expect(takeSecret(at, history)).toBe('abc_DEF-123');
    expect(history.urls).toEqual(['/remote/K7QM']);
  });

  it('does nothing without one', () => {
    const history = fakeHistory();
    expect(takeSecret({ pathname: '/remote/K7QM', search: '', hash: '' }, history)).toBeNull();
    expect(history.urls).toEqual([]);
  });
});
