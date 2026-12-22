import { describe, expect, it } from 'vitest';
import { checkNick, isOffensive } from '../src/room/quizNick.js';

const nickOf = (raw: string) => {
  const checked = checkNick(raw);
  return checked.ok ? checked.nick : checked.reason;
};

describe('nickname', () => {
  it('is normalized before it is measured', () => {
    expect(nickOf('  Ana   Maria \t')).toBe('Ana Maria');
    expect(nickOf('Ａｎａ１２')).toBe('Ana12');
    expect(nickOf('João')).toBe('João');
    expect(nickOf('dr. Zé_2-b')).toBe('dr. Zé_2-b');
    expect(nickOf('abc')).toBe('abc');
    expect(nickOf('Łukasz Bjørn')).toBe('Łukasz Bjørn');
    expect(nickOf('Đặng Weiß')).toBe('Đặng Weiß');
    expect(nickOf('a'.repeat(16))).toBe('a'.repeat(16));
  });

  it('is 3 to 16 Latin letters, digits, spaces and _ . -', () => {
    const invalid = [
      '',
      '   ',
      'ab',
      ' a b'.trim().slice(0, 2),
      'a'.repeat(17),
      '<b>Ana</b>',
      'ᴘᴜᴛᴀ',
      'ꜱʜɪᴛ',
      'Aɴa',
      'ƿuta',
      'Ana&Bia',
      'Ana!',
      'p@ulo',
      'a$tro',
      'Ana😀',
      'Ana​',
      'Аna',
      'ㅤㅤㅤ',
      'Aná́́́',
      '...',
      '- _ -',
    ];
    for (const raw of invalid) expect([raw, nickOf(raw)]).toEqual([raw, 'invalid']);
  });

  it('is unique without case and accents', () => {
    const keys = ['João Ávila', 'joão ávila', 'JOAO AVILA'].map((raw) => {
      const checked = checkNick(raw);
      return checked.ok ? checked.key : null;
    });
    expect(keys).toEqual(['joao avila', 'joao avila', 'joao avila']);
  });

  it('refuses offensive words, whatever their case, accents, swaps and spacing', () => {
    const blocked = [
      'puta',
      'PUTA',
      'Pútá',
      'p.u.t.a',
      'P U T A',
      'pørra',
      'P0rra',
      'c4r4lh0',
      'Seu Merda',
      'merdas',
      'V1ADO',
      'puta2000',
      'F4G',
      '5h1t',
      'fuck you',
      'xXfuckXx',
      'B1tch',
      'Hitler',
      'cu_doce',
    ];
    for (const raw of blocked) expect([raw, nickOf(raw)]).toEqual([raw, 'blocked']);
  });

  it('knows the swaps even for characters a nickname may not have', () => {
    for (const word of ['put@', '@$$', 'a$$', 'b0$t@']) expect(isOffensive(word)).toBe(true);
  });

  it('does not refuse ordinary words for containing a piece of another', () => {
    const fine = [
      'Computador',
      'Assis',
      'Cuiabá',
      'Scunthorpe',
      'Cassandra',
      'Curitiba',
      'Pinto',
      'Dickens',
      'Porrada',
      'Analisa',
      'Raphaela',
      'Deputada',
      'Disputa',
      'Player 455',
      'Sala 4 55',
      'Ana4',
    ];
    for (const raw of fine) expect([raw, nickOf(raw)]).toEqual([raw, raw]);
  });
});
