import { describe, expect, it } from 'vitest';
import { zoneOf } from './zones.ts';

describe('zones', () => {
  it('groups the routes that share a content security policy', () => {
    expect(['/', '/privacidade', '/termos', '/denunciar'].map(zoneOf)).toEqual(
      Array(4).fill('site'),
    );
    expect(['/entrar', '/app', '/app/d/1'].map(zoneOf)).toEqual(Array(3).fill('account'));
    expect(['/j/K7QM', '/screen', '/remote/K7QM'].map(zoneOf)).toEqual(Array(3).fill('live'));
  });
});
