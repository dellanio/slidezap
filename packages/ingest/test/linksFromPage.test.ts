import { describe, expect, it } from 'vitest';
import { linksFromPage, numberLinks, type PageAnnotation } from '../src/linksFromPage.ts';
import type { TextRun } from '../src/text.ts';

/** Ten units tall and five wide per character. */
const run = (str: string, x: number, y: number): TextRun => ({
  str,
  transform: [10, 0, 0, 10, x, y],
  width: str.length * 5,
  height: 10,
});

const link = (url: string, rect: number[]): PageAnnotation => ({ subtype: 'Link', url, rect });
/** The box around `chars` characters written at (x, y). */
const around = (x: number, y: number, chars: number) => [x, y - 2, x + chars * 5, y + 10];

const found = (annotations: PageAnnotation[], runs: TextRun[] = []) =>
  linksFromPage(3, annotations, runs).map(({ label, url }) => [label, url]);

describe('link annotations', () => {
  it('labels with the words under the box, even inside a longer run', () => {
    const runs = [run('Veja o guia aqui hoje', 0, 100)];
    const box = around(35, 100, 'guia aqui'.length);
    expect(found([link('https://example.com/g', box)], runs)).toEqual([
      ['guia aqui', 'https://example.com/g'],
    ]);
  });

  it('labels with the domain when there is no text', () => {
    expect(found([link('https://www.exemplo.org.br/mapa', [0, 0, 10, 10])])).toEqual([
      ['exemplo.org.br', 'https://www.exemplo.org.br/mapa'],
    ]);
  });

  it.each([
    'https://example.com/pagina',
    'www.example.com/pagina',
    'example.com/pagina',
    'https://example.com/pag...',
    'https://outro.example/falso',
  ])('labels with the domain when the text is an address: %s', (text) => {
    const box = around(0, 100, text.length);
    expect(found([link('https://example.com/pagina', box)], [run(text, 0, 100)])).toEqual([
      ['example.com', 'https://example.com/pagina'],
    ]);
  });

  it('refuses other schemes and credentials', () => {
    const annotations = [
      { subtype: 'Link', unsafeUrl: 'javascript:alert(1)', rect: [0, 0, 1, 1] },
      link('https://visitante:exemplo@example.com/', [0, 0, 1, 1]),
      link('mailto:alguem@example.com', [0, 0, 1, 1]),
      { subtype: 'Link', rect: [0, 0, 1, 1] },
      { subtype: 'Text', url: 'https://example.com/', rect: [0, 0, 1, 1] },
    ];
    expect(found(annotations)).toEqual([]);
  });

  it('merges a link broken over two lines and lists the address once', () => {
    const runs = [run('Guia de', 0, 100), run('plantio', 0, 88)];
    const url = 'https://example.com/g';
    expect(found([link(url, around(0, 100, 7)), link(url, around(0, 88, 7))], runs)).toEqual([
      ['Guia de plantio', url],
    ]);
  });

  it('keeps the label within 120 characters', () => {
    const text = 'muda '.repeat(40).trim();
    const [[label] = ['']] = found(
      [link('https://example.com/', around(0, 100, text.length))],
      [run(text, 0, 100)],
    );
    expect(label?.length).toBeLessThanOrEqual(120);
    expect(label?.startsWith('muda muda')).toBe(true);
  });
});

describe('addresses in the text', () => {
  it('finds http, https and www, without the punctuation around', () => {
    const runs = [
      run('Leia (https://example.com/a_(b)).', 0, 100),
      run('e www.exemplo.org.br, depois http://example.com/c?x=1!', 0, 80),
    ];
    expect(found([], runs)).toEqual([
      ['example.com', 'https://example.com/a_(b)'],
      ['exemplo.org.br', 'https://www.exemplo.org.br/'],
      ['example.com', 'http://example.com/c?x=1'],
    ]);
  });

  it('ignores what only looks like one', () => {
    const runs = [
      run('contato@www.loja.example ftp://example.com www. relatorio.pdf', 0, 100),
      run('https://a:b@example.com/', 0, 80),
    ];
    expect(found([], runs)).toEqual([]);
  });

  it('joins an address split into several runs', () => {
    expect(found([], [run('https://exam', 0, 100), run('ple.com/x', 60, 100)])).toEqual([
      ['example.com', 'https://example.com/x'],
    ]);
  });

  it('does not repeat an address on the same slide', () => {
    const runs = [run('https://example.com/a https://example.com/a', 0, 100)];
    expect(found([link('https://example.com/a', [500, 500, 510, 510])], runs)).toHaveLength(1);
  });

  it('does not list the written address of an annotated link', () => {
    const written = 'https://example.com/muito/long';
    const box = around(0, 100, written.length);
    expect(found([link('https://example.com/destino', box)], [run(written, 0, 100)])).toEqual([
      ['example.com', 'https://example.com/destino'],
    ]);
  });
});

describe('numberLinks', () => {
  it('gives short ids, turns links on and stops at 200', () => {
    const many = Array.from({ length: 230 }, (_, i) => ({
      slide: 1,
      label: 'x',
      url: `https://example.com/${i}`,
    }));
    const links = numberLinks(many);
    expect(links).toHaveLength(200);
    expect(links[0]).toEqual({
      id: 'l1',
      slide: 1,
      label: 'x',
      url: 'https://example.com/0',
      active: true,
    });
    expect(links.at(-1)?.id).toBe('l200');
  });
});
