import { PALETTES, PLAIN_COLORS, contrast } from '@slidezap/protocol';
import { describe, expect, it } from 'vitest';
import {
  amountColumns,
  amountWidth,
  barsOf,
  bodyScale,
  colorStyle,
  longestWord,
  mix,
  titleScale,
  wideItems,
} from './arrange.ts';

describe('sizes', () => {
  it('counts letters, not bytes', () => {
    expect(longestWord('A participação dos vizinhos')).toBe(12);
    expect(longestWord('')).toBe(1);
  });

  it('gives a percent sign more room than a comma', () => {
    expect(amountWidth('68%')).toBeCloseTo(3.65);
    expect(amountWidth('1,5')).toBeCloseTo(2.55);
  });

  it('shrinks with what there is to read, and never grows back', () => {
    const titles = [10, 40, 60, 100, 160].map((size) => titleScale('a'.repeat(size)));
    expect(titles).toEqual([...titles].sort((a, b) => b - a));
    const bodies = [40, 150, 300, 500, 900].map((size) =>
      bodyScale({ kind: 'text', title: 'T', paragraphs: ['a'.repeat(size)] }),
    );
    expect(bodies).toEqual([...bodies].sort((a, b) => b - a));
    expect(new Set(bodies).size).toBe(5);
  });
});

describe('items', () => {
  const items = (...texts: string[]) => texts.map((text) => ({ text }));

  it('puts the short ones side by side, never one alone', () => {
    expect(wideItems(items('Sol', 'Sombra', 'Vento'))).toEqual([false, false, true]);
    expect(wideItems(items('Sol', 'a '.repeat(30), 'Vento', 'Chuva'))).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it('gives the whole line to a long word and to what has details', () => {
    expect(wideItems(items('Responsabilidade', 'Sol', 'Mar'))).toEqual([true, false, false]);
    const [first] = wideItems([{ text: 'Sol', detail: ['a '.repeat(30)] }, { text: 'Mar' }]);
    expect(first).toBe(true);
  });
});

describe('tables and charts', () => {
  it('tells columns of amounts from columns of words', () => {
    const rows = [{ cells: ['R$ 12', 'Março', ''] }, { cells: ['R$ 9', 'Maio', '3'] }];
    expect(amountColumns(rows)).toEqual([true, false, true]);
    expect(amountColumns([])).toEqual([]);
  });

  it('measures the bars against the largest and marks it', () => {
    const { bars, upright } = barsOf([
      { name: '2023', value: 5, label: '5' },
      { name: '2024', value: 20, label: '20' },
      { name: '2025', value: 10, label: '10' },
    ]);
    expect(bars.map(({ size, top }) => [size, top])).toEqual([
      [25, false],
      [100, true],
      [50, false],
    ]);
    expect(upright).toBe(true);
    expect(barsOf([{ name: 'Café coado', value: 1, label: '1' }]).upright).toBe(false);
  });

  it('draws a chart of zeros without dividing by them', () => {
    const { bars } = barsOf([{ name: 'A', value: 0, label: '0' }]);
    expect(bars[0]).toMatchObject({ size: 0, top: false });
  });
});

describe('colours', () => {
  it('mixes two colours', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mix('#102030', '#ffffff', 1)).toBe('#102030');
  });

  it.each(Object.entries({ ...PALETTES, plain: PLAIN_COLORS }))(
    'keeps every text of %s readable on its ground',
    (_, colors) => {
      const value = Object.fromEntries(
        colorStyle(colors)
          .split(';')
          .map((each) => each.slice(2).split(':')),
      ) as Record<string, string>;
      const pairs = [
        ['on-strong', 'strong'],
        ['on-second', 'second'],
        ['on-soft', 'soft'],
        ['on-glow', 'glow'],
        ['quiet-on-night', 'night'],
      ].map(([text = '', ground = '']) => contrast(value[text] ?? '', value[ground] ?? ''));
      expect(Math.min(...pairs, contrast(value['quiet'] ?? '', '#ffffff'))).toBeGreaterThanOrEqual(
        4.5,
      );
    },
  );
});
