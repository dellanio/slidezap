import { describe, expect, it } from 'vitest';
import { cleanText, clip, groupLines, titleFromRuns, type TextRun } from '../src/text.ts';

/** A level run; each character is half as wide as the font is tall. */
const run = (str: string, x: number, y: number, size = 10): TextRun => ({
  str,
  transform: [size, 0, 0, size, x, y],
  width: str.length * size * 0.5,
  height: size,
});

describe('groupLines', () => {
  it('joins the pieces of a line, spacing only where there is a gap', () => {
    const lines = groupLines([run('pla', 0, 100), run('ntio', 15, 100), run('urbano', 40, 100)]);
    expect(lines.map((line) => line.text)).toEqual(['plantio urbano']);
    expect(lines[0]?.at).toHaveLength('plantio urbano'.length);
  });

  it('keeps distant columns apart and ignores text drawn twice', () => {
    const lines = groupLines([
      run('Sombra', 0, 100),
      run('Sombra', 0.5, 100),
      run('Rega', 400, 100),
    ]);
    expect(lines.map((line) => line.text)).toEqual(['Sombra', 'Rega']);
  });

  it('skips empty and blank runs', () => {
    expect(groupLines([run('', 0, 0), run('   ', 0, 0)])).toEqual([]);
  });
});

describe('titleFromRuns', () => {
  it('takes the largest text of the page', () => {
    const runs = [run('um rodapé qualquer', 0, 20), run('Plano de rega', 0, 400, 36)];
    expect(titleFromRuns(runs)).toBe('Plano de rega');
  });

  it('joins a title broken over two lines', () => {
    const runs = [
      run('Cuidados no', 0, 400, 36),
      run('primeiro ano', 0, 360, 36),
      run('Texto corrido', 0, 300),
      run('Outra seção', 0, 100, 36),
    ];
    expect(titleFromRuns(runs)).toBe('Cuidados no primeiro ano');
  });

  it('prefers words over a huge number', () => {
    expect(titleFromRuns([run('42', 0, 300, 90), run('mudas plantadas', 0, 200, 24)])).toBe(
      'mudas plantadas',
    );
    expect(titleFromRuns([run('42', 0, 300, 90)])).toBe('42');
  });

  it('cuts at 80 characters without line breaks', () => {
    const title = titleFromRuns([run(`Muda\n${'árvore '.repeat(20)}`, 0, 0, 30)]);
    expect(title?.length).toBeLessThanOrEqual(80);
    expect(title).toMatch(/^Muda árvore .*árvore$/);
  });

  it('returns null without words or numbers', () => {
    expect(titleFromRuns([])).toBeNull();
    expect(titleFromRuns([run('•', 0, 0, 40)])).toBeNull();
  });
});

describe('clip and cleanText', () => {
  it('does not split a surrogate pair', () => {
    expect(clip(`${'a'.repeat(9)}🌳`, 10)).toBe('a'.repeat(9));
  });

  it('removes invisible direction marks and control characters', () => {
    expect(cleanText(' a\u202eb\u200b\u0007  c ')).toBe('ab c');
  });
});
