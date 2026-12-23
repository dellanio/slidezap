import { describe, expect, it } from 'vitest';
import { zoneOf } from './zones.ts';

describe('zones', () => {
  it('groups the routes that share a content security policy', () => {
    const site = ['/', '/privacidade', '/termos', '/en', '/en/privacy', '/en/terms'];
    expect(site.map(zoneOf)).toEqual(site.map(() => 'site'));
    expect(zoneOf('/denunciar')).toBe('report');
    expect(['/entrar', '/app', '/app/d/1'].map(zoneOf)).toEqual(Array(3).fill('account'));
    expect(['/j/K7QM', '/screen', '/remote/K7QM'].map(zoneOf)).toEqual(Array(3).fill('live'));
  });
});
