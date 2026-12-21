// Builds small fictitious decks for tests: urban tree planting, reserved example domains.
// Usage: node scripts/make-test-pdf.mjs --pages 40 --out <file> [--portrait] [--locked]
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { PDFDocument, PDFString, StandardFonts, rgb } from 'pdf-lib';

const TITLES = [
  'Arborização urbana',
  'Escolha das espécies',
  'Cuidados no primeiro ano',
  'Sombra e temperatura',
  'Calçadas e raízes',
  'Participação dos moradores',
  'Plano de rega',
  'Mapa das mudas',
];

const LINES = [
  'Uma rua arborizada fica mais fresca e convida a caminhar.',
  'Antes de plantar, observe a fiação, a largura da calçada e o solo.',
  'Mudas com um metro e meio pegam melhor e pedem menos reparo.',
];

const PALETTE = [rgb(0.13, 0.55, 0.33), rgb(0.95, 0.66, 0.16), rgb(0.2, 0.42, 0.75)];
const INK = rgb(0.1, 0.12, 0.16);
const DATE = new Date(Date.UTC(2020, 0, 1));

function addLink(doc, page, [x, y, width, height], url) {
  const annotation = doc.context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: [x, y, x + width, y + height],
    Border: [0, 0, 0],
    A: { Type: 'Action', S: 'URI', URI: PDFString.of(url) },
  });
  page.node.addAnnot(doc.context.register(annotation));
}

/**
 * Page 1 holds every kind of link, including a `javascript:` one and one with a user and password,
 * which must be refused. Every tenth page holds shapes only, without any text.
 *
 * @param {{ pages?: number, portrait?: boolean }} [options]
 * @returns {Promise<Uint8Array>}
 */
export async function makeTestPdf({ pages = 10, portrait = false } = {}) {
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.setTitle('Arborização urbana (exemplo)');
  doc.setCreationDate(DATE);
  doc.setModificationDate(DATE);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const [width, height] = portrait ? [540, 960] : [960, 540];
  const bodySize = portrait ? 14 : 18;
  const left = 40;

  for (let n = 1; n <= pages; n++) {
    const page = doc.addPage([width, height]);
    const color = PALETTE[n % PALETTE.length];
    page.drawRectangle({ x: 0, y: height - 16, width, height: 16, color });
    for (let i = 0; i < 4; i++) {
      page.drawCircle({
        x: width - 60 - i * 70,
        y: 70 + ((n + i) % 3) * 18,
        size: 24 + ((n * (i + 1)) % 4) * 6,
        color: PALETTE[(n + i) % PALETTE.length],
        opacity: 0.85,
      });
    }
    if (n % 10 === 0) continue;

    const text = (value, y, size = bodySize, face = font) =>
      page.drawText(value, { x: left, y, size, font: face, color: INK });
    const linkedText = (value, y, url) => {
      text(value, y);
      addLink(doc, page, [left, y - 4, font.widthOfTextAtSize(value, bodySize), bodySize + 4], url);
    };

    text(TITLES[(n - 1) % TITLES.length], height - 80, portrait ? 34 : 40, bold);
    LINES.forEach((line, i) => text(line, height - 140 - i * 28));
    linkedText('Guia de plantio', height - 250, `https://example.com/guia?pagina=${n}`);

    if (n % 3 === 1) {
      // Below the text and clear of it, in both orientations.
      const box = [width - 200, height - 430, 120, 90];
      page.drawRectangle({ x: box[0], y: box[1], width: box[2], height: box[3], color });
      addLink(doc, page, box, 'https://exemplo.org.br/mapa');
    }
    if (n % 4 === 1) text(`Mais em https://exemplo.org.br/especies/${n}.`, height - 290);
    if (n === 2) text('Visite www.exemplo.org.br para participar.', height - 330);
    if (n === 1) {
      linkedText('Atalho recusado', height - 360, 'javascript:alert(1)');
      linkedText('Área restrita', height - 390, 'https://visitante:exemplo@example.com/area');
    }
  }
  return doc.save({ useObjectStreams: false });
}

const PASSWORD_PADDING = Buffer.from(
  '28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a',
  'hex',
);

const md5 = (...parts) => createHash('md5').update(Buffer.concat(parts)).digest();

function rc4(key, data) {
  const s = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  let i = 0;
  let j = 0;
  return Buffer.from(
    data.map((byte) => {
      i = (i + 1) & 255;
      j = (j + s[i]) & 255;
      [s[i], s[j]] = [s[j], s[i]];
      return byte ^ s[(s[i] + s[j]) & 255];
    }),
  );
}

const pad = (password) =>
  Buffer.concat([Buffer.from(password, 'latin1'), PASSWORD_PADDING]).subarray(0, 32);

/**
 * One blank page that asks for a password to open. pdf-lib cannot encrypt, so the file is written
 * by hand with the oldest standard security handler (40-bit RC4), which every reader knows.
 *
 * @returns {Uint8Array}
 */
export function makeLockedPdf() {
  const permissions = -4;
  const id = md5(Buffer.from('slidezap test file'));
  const owner = rc4(md5(pad('dono')).subarray(0, 5), pad('segredo'));
  const flags = Buffer.alloc(4);
  flags.writeInt32LE(permissions);
  const key = md5(pad('segredo'), owner, flags, id).subarray(0, 5);
  const user = rc4(key, PASSWORD_PADDING);

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 960 540] >>',
    `<< /Filter /Standard /V 1 /R 2 /P ${permissions}` +
      ` /O <${owner.toString('hex')}> /U <${user.toString('hex')}> >>`,
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, i) => {
    const offset = body.length;
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  body +=
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Encrypt 4 0 R` +
    ` /ID [<${id.toString('hex')}> <${id.toString('hex')}>] >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(body, 'latin1'));
}

async function main(args) {
  const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
  const out = value('--out');
  const pages = Number(value('--pages') ?? 10);
  if (!out || !Number.isInteger(pages) || pages < 1) {
    console.error('Usage: make-test-pdf.mjs --pages <n> --out <file> [--portrait] [--locked]');
    process.exitCode = 1;
    return;
  }
  const bytes = args.includes('--locked')
    ? makeLockedPdf()
    : await makeTestPdf({ pages, portrait: args.includes('--portrait') });
  await writeFile(out, bytes);
  console.log(`${out}: ${bytes.length} bytes`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2));
}
