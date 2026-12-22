import { describe, expect, it } from 'vitest';
import { loadNoteSize, NOTE_SIZES, saveNoteSize, stepNoteSize } from './noteSize.ts';

function memory(initial?: string) {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set('slidezap.notes.size', initial);
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe('size of the notes', () => {
  it('is kept on the phone', () => {
    const store = memory();
    expect(loadNoteSize(() => store)).toBe(19);
    saveNoteSize(26, () => store);
    expect(loadNoteSize(() => store)).toBe(26);
  });

  it('ignores a value it does not offer, and survives blocked storage', () => {
    expect(loadNoteSize(() => memory('200'))).toBe(19);
    expect(loadNoteSize(() => memory('abc'))).toBe(19);
    const blocked = () => {
      throw new Error('SecurityError');
    };
    expect(loadNoteSize(blocked)).toBe(19);
    expect(() => saveNoteSize(22, blocked)).not.toThrow();
  });

  it('steps between the sizes and stops at the ends', () => {
    expect(stepNoteSize(19, 1)).toBe(22);
    expect(stepNoteSize(19, -1)).toBe(16);
    expect(stepNoteSize(NOTE_SIZES[0], -1)).toBe(16);
    expect(stepNoteSize(30, 1)).toBe(30);
  });
});
