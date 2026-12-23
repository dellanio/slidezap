import { PLAIN_COLORS, type DeckPhone } from '@slidezap/protocol';
import { describe, expect, it } from 'vitest';
import { sameTalk, withReading } from './phoneChoice.ts';

const reading = {
  own: PLAIN_COLORS,
  slides: [{ n: 1, content: { kind: 'cover' as const, title: 'Olá' } }],
};
const chosen: DeckPhone = {
  layout: 'cinema',
  palette: 'ocean',
  own: { ...PLAIN_COLORS, strong: '#112233' },
  slides: [],
  pictures: [2],
};

describe('a new reading', () => {
  it('chooses nothing for the presenter', () => {
    expect(withReading(null, reading, { sameFile: true })).toEqual({
      layout: null,
      palette: 'slides',
      pictures: [],
      ...reading,
    });
  });

  it('keeps the choices, and the pictures only while the file is the same', () => {
    const same = withReading(chosen, reading, { sameFile: true });
    expect(same).toEqual({ ...chosen, ...reading });
    expect(withReading(chosen, reading, { sameFile: false })).toEqual({ ...same, pictures: [] });
  });
});

describe('the file chosen to be read again', () => {
  const titles = (...list: string[]) => list.map((title, at) => ({ n: at + 1, title }));

  it('is the same talk when most titles match', () => {
    const stored = titles('Capa', 'Metas', 'Fim');
    expect(sameTalk(titles('capa ', 'Metas', 'Obrigado'), stored)).toBe(true);
    expect(sameTalk(titles('Capa', 'Vendas', 'Obrigado'), stored)).toBe(false);
    expect(sameTalk(titles('Capa', 'Metas'), stored)).toBe(false);
  });
});
