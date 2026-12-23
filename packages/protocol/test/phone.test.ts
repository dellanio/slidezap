import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import {
  colorsOf,
  contrast,
  ink,
  PALETTES,
  PHONE_PALETTES,
  PLAIN_COLORS,
  roomPhone,
  type DeckPhone,
  type PhoneContent,
} from '../src/index.ts';
import { deckPhoneSchema } from '../src/schemas.ts';

const text = (title: string): PhoneContent => ({ kind: 'text', title, paragraphs: ['Um texto.'] });

const phone = (changes: Partial<DeckPhone> = {}): DeckPhone => ({
  layout: 'poster',
  palette: 'slides',
  own: PLAIN_COLORS,
  slides: [1, 2, 3].map((n) => ({ n, content: text(`Slide ${n}`) })),
  pictures: [],
  ...changes,
});

describe('palettes', () => {
  it.each(Object.entries({ ...PALETTES, plain: PLAIN_COLORS }))(
    '%s can be read everywhere a layout puts text',
    (_name, colors) => {
      for (const role of ['strong', 'second', 'glow', 'soft', 'dark'] as const) {
        const ground = colors[role];
        expect(contrast(ink(ground, colors), ground), role).toBeGreaterThanOrEqual(4.5);
      }
      // Coloured text: on paper, and on the ground of the dark layout.
      expect(contrast(colors.strong, '#ffffff')).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.dark, '#ffffff')).toBeGreaterThanOrEqual(7);
      expect(contrast(colors.dark, colors.soft)).toBeGreaterThanOrEqual(7);
      expect(contrast(colors.glow, colors.night)).toBeGreaterThanOrEqual(7);
    },
  );

  it('offers the colours of the PDF first, and five more', () => {
    expect(PHONE_PALETTES).toHaveLength(6);
    expect(PHONE_PALETTES[0]).toBe('slides');
    expect(colorsOf(phone())).toBe(PLAIN_COLORS);
    expect(colorsOf(phone({ palette: 'beach' }))).toBe(PALETTES.beach);
  });
});

describe('roomPhone', () => {
  it('is nothing while the presenter has not chosen a layout', () => {
    expect(roomPhone(null, 3)).toBeNull();
    expect(roomPhone(phone({ layout: null }), 3)).toBeNull();
  });

  it('leaves out the slides wanted as pictures, and those past the end', () => {
    const room = roomPhone(phone({ pictures: [2], palette: 'ocean' }), 2);
    expect(room).toEqual({
      layout: 'poster',
      colors: PALETTES.ocean,
      slides: { '1': text('Slide 1') },
    });
  });
});

describe('deckPhoneSchema', () => {
  const accepts = (content: unknown, changes = {}) =>
    v.safeParse(deckPhoneSchema, {
      rev: 0,
      ...phone(),
      slides: [{ n: 1, content }],
      ...changes,
    }).success;
  const row = (...cells: string[]) => ({ name: 'Wait', cells });
  const table = (...rows: object[]) => ({ kind: 'table', title: 'T', head: ['', 'A', 'B'], rows });
  const photo = { x: 0.1, y: 0, w: 0.5, h: 1 };

  it('takes every kind of slide', () => {
    for (const content of [
      { kind: 'cover', title: 'T', subtitle: 'S', text: 'Who' },
      { kind: 'text', title: 'T', paragraphs: [], photo },
      { kind: 'topics', title: 'T', items: [{ text: 'a' }, { text: 'b', detail: ['c'] }] },
      { kind: 'number', value: '72%', text: 'of all' },
      table(row('1', ''), row('2', '3')),
      {
        kind: 'chart',
        title: 'T',
        points: [1, 2].map((value) => ({ name: 'n', value, label: 'l' })),
      },
      { kind: 'sides', title: 'T', sides: ['a', 'b'].map((name) => ({ name, items: ['x'] })) },
      { kind: 'quote', text: 'Q', author: 'A' },
    ]) {
      expect(accepts(content), content.kind).toBe(true);
    }
  });

  it('refuses what a layout could not draw', () => {
    for (const content of [
      { kind: 'video', title: 'T' },
      { kind: 'text', title: '', paragraphs: [] },
      { kind: 'text', title: 'T', paragraphs: [], html: '<b>' },
      { kind: 'text', title: 'T', paragraphs: [], photo: { ...photo, w: 0 } },
      { kind: 'text', title: 'T', paragraphs: [], photo: { ...photo, x: 2 } },
      { kind: 'topics', title: 'T', items: [{ text: 'alone' }] },
      table(row('1')),
      { kind: 'chart', title: 'T', points: [{ name: 'n', value: -1, label: 'l' }] },
    ]) {
      expect(accepts(content), JSON.stringify(content)).toBe(false);
    }
  });

  it('refuses a colour that is not one, repeated slides and too much text', () => {
    const content = text('T');
    expect(accepts(content)).toBe(true);
    expect(accepts(content, { own: { ...PLAIN_COLORS, glow: 'red' } })).toBe(false);
    expect(accepts(content, { pictures: [1, 1] })).toBe(false);
    const long = { ...content, paragraphs: Array.from({ length: 4 }, () => 'x'.repeat(700)) };
    const slides = Array.from({ length: 80 }, (_, i) => ({ n: i + 1, content: long }));
    expect(accepts(content, { slides })).toBe(false);
  });
});
