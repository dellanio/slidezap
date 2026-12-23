/** The words of real PDF pages, and the slides which have to stay pictures. */
import { PHONE_LIMITS, type PhoneContent } from '@slidezap/protocol';
import { deckPhoneSchema } from '@slidezap/protocol/schemas';
import { PDFDocument, StandardFonts, degrees, rgb, type PDFPage, type PDFFont } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { openDocument } from '../src/document.ts';
import { amountOf, isAmount } from '../src/phone/grids.ts';
import { readPdfWords } from '../src/index.ts';
import { readPages } from '../src/reader.ts';

const [WIDTH, HEIGHT] = [960, 540];
const INK = rgb(0.1, 0.13, 0.2);
const ACCENT = rgb(0.75, 0.31, 0.13);
const PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

/** Draws from the top left corner, as people think of slides. */
class Slide {
  constructor(
    readonly page: PDFPage,
    readonly font: PDFFont,
    readonly picture: Awaited<ReturnType<PDFDocument['embedPng']>>,
  ) {}

  text(x: number, y: number, text: string, size = 20, turned = 0) {
    const at = { x, y: HEIGHT - y, size, font: this.font, color: INK, rotate: degrees(turned) };
    this.page.drawText(text, at);
    return this;
  }

  box(x: number, y: number, width: number, height: number, color = ACCENT) {
    this.page.drawRectangle({ x, y: HEIGHT - y - height, width, height, color });
    return this;
  }

  photo(x: number, y: number, width: number, height: number) {
    this.page.drawImage(this.picture, { x, y: HEIGHT - y - height, width, height });
    return this;
  }
}

type Draw = (slide: Slide) => unknown;

async function pdfOf(...draws: Draw[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const picture = await doc.embedPng(PIXEL);
  for (const draw of draws) draw(new Slide(doc.addPage([WIDTH, HEIGHT]), font, picture));
  return doc.save();
}

async function read(...draws: Draw[]) {
  const opened = await openDocument(new Blob([(await pdfOf(...draws)) as BlobPart]), {});
  if (!opened.ok) throw new Error(opened.reason);
  try {
    return (await readPages(opened.pdf, {})).phone;
  } finally {
    await opened.close();
  }
}

/** The content of a slide which is not the first one of the talk. */
async function contentOf(draw: Draw): Promise<PhoneContent | null> {
  const { slides } = await read((slide) => slide.text(60, 80, 'Hortas', 44), draw);
  return slides.find(({ n }) => n === 2)?.content ?? null;
}

/** Every text inside a content, whatever its kind. */
const textsIn = (value: unknown): string[] => {
  if (typeof value === 'string') return [value];
  return typeof value === 'object' && value ? Object.values(value).flatMap(textsIn) : [];
};

const titled =
  (draw: Draw): Draw =>
  (slide) =>
    draw(slide.text(60, 80, 'O título do slide', 40));

describe('slides that can be told apart', () => {
  it('reads the cover', async () => {
    const { slides } = await read((slide) =>
      slide
        .text(300, 240, 'Hortas nas escolas', 44)
        .text(380, 300, 'Encontro de professores', 20)
        .text(420, 330, 'Agosto de 2026', 20),
    );
    expect(slides).toEqual([
      {
        n: 1,
        content: {
          kind: 'cover',
          title: 'Hortas nas escolas',
          subtitle: 'Encontro de professores',
          text: 'Agosto de 2026',
        },
      },
    ]);
  });

  it('joins the lines of a paragraph, and keeps paragraphs apart', async () => {
    const content = await contentOf(
      titled((slide) =>
        slide
          .text(60, 160, 'A turma transformou o fundo do pátio em um canteiro de temperos e de')
          .text(60, 186, 'flores para a escola inteira.')
          .text(60, 240, 'Hoje a cozinha usa a salsinha de lá.'),
      ),
    );
    expect(content).toEqual({
      kind: 'text',
      title: 'O título do slide',
      paragraphs: [
        'A turma transformou o fundo do pátio em um canteiro de temperos e de flores para a escola inteira.',
        'Hoje a cozinha usa a salsinha de lá.',
      ],
    });
  });

  it('reads bullets, the lines under them and what comes before', async () => {
    const content = await contentOf(
      titled((slide) =>
        slide
          .text(60, 150, 'Antes de plantar, fale com:')
          .text(60, 190, '•')
          .text(84, 190, 'A direção da escola, que precisa saber de tudo o que vai mudar no')
          .text(84, 216, 'pátio')
          .text(100, 250, '•')
          .text(120, 250, 'com um mês de antecedência')
          .text(60, 290, '•   As famílias'),
      ),
    );
    expect(content).toEqual({
      kind: 'topics',
      title: 'O título do slide',
      lead: 'Antes de plantar, fale com:',
      items: [
        {
          text: 'A direção da escola, que precisa saber de tudo o que vai mudar no pátio',
          detail: ['com um mês de antecedência'],
        },
        { text: 'As famílias' },
      ],
    });
  });

  it('reads numbered steps', async () => {
    const content = await contentOf(
      titled((slide) =>
        ['Semear', 'Regar', 'Colher'].forEach((step, i) =>
          slide.text(60, 180 + i * 40, `${i + 1}. ${step}`),
        ),
      ),
    );
    expect(content).toMatchObject({
      kind: 'topics',
      numbered: true,
      items: [{ text: 'Semear' }, { text: 'Regar' }, { text: 'Colher' }],
    });
  });

  it('reads one number, its meaning and its source', async () => {
    const content = await contentOf((slide) =>
      slide
        .text(280, 280, '72%', 180)
        .text(300, 380, 'das turmas continuaram', 28)
        .text(60, 520, 'Fonte: secretaria da escola', 11),
    );
    expect(content).toEqual({
      kind: 'number',
      value: '72%',
      text: 'das turmas continuaram',
      note: 'Fonte: secretaria da escola',
    });
  });

  it('reads a table with values, and one with rules', async () => {
    const cells = (rows: string[][]) => (slide: Slide) =>
      rows.forEach((row, y) =>
        row.forEach((cell, x) => slide.text(60 + x * 280, 180 + y * 40, cell)),
      );
    const measured = await contentOf(
      titled(
        cells([
          ['Meta', 'Hoje', 'Junho'],
          ['Espera', '9 min', '6 min'],
          ['Avaliação', '4,5', '4,7'],
        ]),
      ),
    );
    expect(measured).toEqual({
      kind: 'table',
      title: 'O título do slide',
      head: ['Meta', 'Hoje', 'Junho'],
      rows: [
        { name: 'Espera', cells: ['9 min', '6 min'] },
        { name: 'Avaliação', cells: ['4,5', '4,7'] },
      ],
    });
    const ruled = await contentOf(
      titled((slide) => {
        for (const y of [190, 230, 270]) slide.box(60, y, 800, 1);
        cells([
          ['Mês', 'Plantar', 'Colher'],
          ['Março', 'Alface', 'Maio'],
          ['Agosto', 'Tomate', 'Novembro'],
        ])(slide);
      }),
    );
    expect(ruled).toMatchObject({ kind: 'table', rows: [{ name: 'Março' }, { name: 'Agosto' }] });
  });

  const bars = (heights: number[]) => (slide: Slide) =>
    ['Fev', 'Abr', 'Jun'].forEach((name, i) => {
      const height = heights[i] ?? 0;
      slide
        .box(120 + i * 200, 460 - height, 100, height)
        .text(158 + i * 200, 450 - height, String([20, 30, 50][i]))
        .text(152 + i * 200, 490, name);
    });

  it('reads a bar chart when the bars agree with the values', async () => {
    expect(await contentOf(titled(bars([100, 150, 250])))).toEqual({
      kind: 'chart',
      title: 'O título do slide',
      points: [
        { name: 'Fev', value: 20, label: '20' },
        { name: 'Abr', value: 30, label: '30' },
        { name: 'Jun', value: 50, label: '50' },
      ],
    });
    // A cut axis: the same labels, but the bars tell another story.
    expect((await contentOf(titled(bars([20, 100, 250]))))?.kind).not.toBe('chart');
  });

  it('reads two sides, stacked cards and a quote', async () => {
    const column = (slide: Slide, x: number, lines: string[]) =>
      lines.forEach((line, i) => slide.text(x, 170 + i * 36, i === 0 ? line : `•  ${line}`));
    expect(
      await contentOf(
        titled((slide) => {
          column(slide, 60, ['No canteiro', 'Cabe mais planta', 'Pede mais espaço']);
          column(slide, 500, ['No vaso', 'Vai para qualquer lugar', 'Seca depressa']);
        }),
      ),
    ).toEqual({
      kind: 'sides',
      title: 'O título do slide',
      sides: [
        { name: 'No canteiro', items: ['Cabe mais planta', 'Pede mais espaço'] },
        { name: 'No vaso', items: ['Vai para qualquer lugar', 'Seca depressa'] },
      ],
    });
    expect(
      await contentOf(
        titled((slide) =>
          ['Regar', 'Podar', 'Colher', 'Cozinhar'].forEach((name, i) => {
            const [x, y] = [60 + (i % 2) * 440, 150 + Math.floor(i / 2) * 170];
            slide.box(x, y, 400, 150, rgb(0.9, 0.93, 0.9));
            slide
              .text(x + 20, y + 50, name, 24)
              .text(x + 20, y + 90, `como ${name.toLowerCase()}`, 16);
          }),
        ),
      ),
    ).toMatchObject({
      kind: 'topics',
      items: ['Regar', 'Podar', 'Colher', 'Cozinhar'].map((name) => ({
        text: name,
        detail: [`como ${name.toLowerCase()}`],
      })),
    });
    expect(
      await contentOf((slide) =>
        slide.text(100, 240, '“Aqui eu aprendi a esperar.”', 40).text(100, 320, 'Lia, 9 anos', 18),
      ),
    ).toEqual({ kind: 'quote', text: 'Aqui eu aprendi a esperar.', author: 'Lia, 9 anos' });
  });

  it('keeps where the photo is', async () => {
    const content = await contentOf(
      titled((slide) => slide.text(60, 180, 'Um texto curto.').photo(480, 0, 480, 540)),
    );
    expect(content).toMatchObject({
      kind: 'text',
      paragraphs: ['Um texto curto.'],
      photo: { x: 0.5, y: 0, w: 0.5, h: 1 },
    });
  });

  it('leaves out the footer, the logo and the number of the page', async () => {
    const names = ['Semear', 'Regar', 'Podar', 'Colher'];
    const { slides } = await read(
      ...names.map(
        (name, i): Draw =>
          (slide) =>
            slide
              .text(60, 80, name, 40)
              .text(60, 200, `Tudo sobre ${name.toLowerCase()} na escola.`)
              .photo(860, 20, 80, 80)
              .text(60, 520, 'Rede de hortas', 12)
              .text(900, 520, String(i + 1), 12),
      ),
    );
    expect(slides).toHaveLength(4);
    expect(JSON.stringify(slides)).not.toMatch(/Rede|photo|note/);
  });
});

describe('slides that stay pictures', () => {
  const cases: [string, Draw][] = [
    ['without text', (slide) => slide.photo(100, 100, 400, 300)],
    [
      'with words over a photo',
      (slide) => slide.photo(0, 0, 960, 540).text(60, 400, 'Obrigado', 60),
    ],
    ['with several photos', titled((s) => s.photo(60, 150, 250, 250).photo(500, 150, 250, 250))],
    [
      'with turned text',
      titled((slide) => slide.text(60, 200, 'Um texto.').text(900, 400, 'Lado', 20, 90)),
    ],
    [
      'with a loose diagram',
      titled((slide) =>
        slide.text(60, 200, 'Causa').text(400, 300, 'Meio do caminho').text(300, 420, 'Fim'),
      ),
    ],
    [
      'with a table too wide for a phone',
      titled((slide) => {
        for (let y = 0; y < 4; y++)
          for (let x = 0; x < 6; x++) slide.text(60 + x * 140, 180 + y * 40, `${x}${y}`);
      }),
    ],
    [
      'with more text than a phone can take',
      titled((slide) => {
        for (let i = 0; i < 30; i++)
          slide.text(60, 120 + i * 13, 'palavras e mais palavras '.repeat(6), 10);
      }),
    ],
  ];
  it.each(cases)('%s', async (_name, draw) => {
    expect(await contentOf(draw)).toBeNull();
  });
});

describe('the reading of a whole presentation', () => {
  it('is accepted by the server, colours included', async () => {
    const bytes = await pdfOf(
      (slide) => slide.box(0, 0, 960, 60).text(60, 200, 'Hortas', 44),
      titled((slide) =>
        slide.text(60, 180, '•  Um').text(60, 220, '•  Dois').photo(500, 100, 400, 400),
      ),
    );
    const words = await readPdfWords(new Blob([bytes as BlobPart]));
    if (!words.ok) throw new Error(words.reason);
    expect(words.slides.map((slide) => slide.title)).toEqual(['Hortas', 'O título do slide']);
    expect(words.phone.own.strong).toBe('#bf4f21');
    const request = { rev: 0, layout: 'poster', palette: 'slides', pictures: [], ...words.phone };
    expect((await deckPhoneSchema['~standard'].validate(request)).issues).toBeUndefined();
  });

  it('never loses a word, wherever the words are', async () => {
    // Fixed pseudo-random places: whatever is told apart must hold every word.
    let seed = 7;
    const next = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
    const vocabulary = ['água', 'terra', 'sol', '12', 'horta', 'mudas', '7%', 'escola'];
    const pages = Array.from({ length: 40 }, () => {
      const lines = Array.from({ length: 1 + next(7) }, (_, i) => ({
        x: 60 + next(3) * 280,
        y: 160 + i * (next(2) * 30 + 6),
        text: Array.from({ length: 1 + next(4) }, () => vocabulary[next(8)]).join(' '),
      }));
      return lines;
    });
    const { slides } = await read(
      ...pages.map((lines): Draw =>
        titled((slide) => lines.forEach(({ x, y, text }) => slide.text(x, y, text, 14))),
      ),
    );
    const words = (text: string) => text.match(/[\p{L}\p{N}]+/gu)?.sort() ?? [];
    for (const { n, content } of slides) {
      const strings = textsIn({ ...content, kind: [] }).join(' ');
      const page = pages[n - 1] ?? [];
      expect(words(strings), `slide ${n}`).toEqual(
        words(`O título do slide ${page.map((line) => line.text).join(' ')}`),
      );
    }
    expect(slides.length).toBeGreaterThan(5);
  });
});

describe('amounts', () => {
  it.each([
    ['1.234', 1234],
    ['1,234', 1234],
    ['4,5', 4.5],
    ['1.234,56', 1234.56],
    ['1,234.56', 1234.56],
    ['1.234.567', 1234567],
    ['R$ 12 mil', 12],
    ['0,125', 0.125],
    ['72%', 72],
  ])('%s', (label, value) => {
    expect(isAmount(label)).toBe(true);
    expect(amountOf(label)).toBe(value);
  });

  it('are not dates, names or versions', () => {
    for (const text of ['12 de maio', 'A1', '10/12', 'v2']) expect(isAmount(text)).toBe(false);
    expect(PHONE_LIMITS.value).toBeGreaterThan(8);
  });
});
