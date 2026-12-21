import { describe, expect, it } from 'vitest';
import { dayAndMonth, displayUrl, imageUrl } from './format.ts';

describe('formatting', () => {
  it('shows the address without the scheme', () => {
    expect(displayUrl('https://slidezap.com.br/j/K7QM')).toBe('slidezap.com.br/j/K7QM');
    expect(displayUrl('http://localhost:5173/j/K7QM/')).toBe('localhost:5173/j/K7QM');
  });

  it('writes the date in the language of the page', () => {
    const at = Date.UTC(2026, 11, 28, 12);
    expect(dayAndMonth(at, 'pt-BR', 'UTC')).toBe('28 de dezembro');
    expect(dayAndMonth(at, 'en', 'UTC')).toBe('December 28');
  });

  it('builds the image address', () => {
    expect(imageUrl('deck1', 'abc')).toBe('/img/deck1/abc');
  });
});
