import { contrast, ink, PLAIN_COLORS } from '@slidezap/protocol';
import { describe, expect, it } from 'vitest';
import { colorsFromPages } from '../src/phone/colors.ts';
import type { PageParts, Shape } from '../src/phone/page.ts';

const shape = (color: string, w: number, h: number): Shape => ({
  kind: 'path',
  simple: true,
  color,
  x: 0,
  y: 0,
  w,
  h,
});
const page = (shapes: Shape[], letters: Record<string, number> = {}): PageParts => ({
  n: 1,
  width: 100,
  height: 100,
  lines: [],
  tilted: false,
  shapes,
  letters,
});

/** The same promises the ready-made palettes keep. */
function expectReadable(colors: ReturnType<typeof colorsFromPages>) {
  for (const role of ['strong', 'second', 'glow', 'soft', 'dark'] as const) {
    expect(colors[role]).toMatch(/^#[0-9a-f]{6}$/);
    expect(contrast(ink(colors[role], colors), colors[role]), role).toBeGreaterThanOrEqual(4.5);
  }
  expect(contrast(colors.strong, '#ffffff')).toBeGreaterThanOrEqual(4.5);
  expect(contrast(colors.dark, colors.soft)).toBeGreaterThanOrEqual(7);
  expect(contrast(colors.dark, '#ffffff')).toBeGreaterThanOrEqual(7);
  expect(contrast(colors.glow, colors.night)).toBeGreaterThanOrEqual(7);
}

describe('colorsFromPages', () => {
  it('keeps the main colour of the slides when it can already be read', () => {
    const colors = colorsFromPages([page([shape('#0a5fa8', 40, 20), shape('#f7931e', 5, 5)])]);
    expect(colors.strong).toBe('#0a5fa8');
    expect(colors.second).toBe('#f7931e');
    expectReadable(colors);
  });

  it('finds the colour of the titles on slides without shapes', () => {
    const colors = colorsFromPages([page([], { '#000000': 900, '#b3123c': 60 })]);
    expect(colors.strong).toBe('#b3123c');
    expectReadable(colors);
  });

  it('uses plain colours for slides in black, white and grey', () => {
    expect(colorsFromPages([])).toBe(PLAIN_COLORS);
    expect(colorsFromPages([page([shape('#808080', 50, 50)], { '#111111': 90 })])).toBe(
      PLAIN_COLORS,
    );
  });

  it('can be read whatever the colours are', () => {
    for (let hue = 0; hue < 360; hue += 15) {
      for (const [low, high] of [
        [0, 255],
        [120, 255],
        [0, 90],
        [100, 160],
      ] as const) {
        const channel = (shift: number) => {
          const t = Math.abs((((hue + shift) / 60) % 6) - 3) - 1;
          const value = low + (high - low) * Math.min(1, Math.max(0, t));
          return Math.round(value).toString(16).padStart(2, '0');
        };
        const color = `#${channel(0)}${channel(240)}${channel(120)}`;
        const beside = `#${channel(120)}${channel(0)}${channel(240)}`;
        expectReadable(colorsFromPages([page([shape(color, 30, 30)])]));
        expectReadable(colorsFromPages([page([shape(color, 30, 30), shape(beside, 20, 20)])]));
      }
    }
  });
});
