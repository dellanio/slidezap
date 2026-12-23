/** Writes a PDF with one picture per page, the only kind of PDF the audience page makes. */

export interface PdfPage {
  jpeg: Blob;
  /** Of the picture, in pixels. */
  width: number;
  height: number;
}

/** A slide of 1920 pixels becomes 960 points wide, the size of a widescreen presentation. */
const POINTS_PER_PIXEL = 0.5;
/** Catalog, list of pages and title. The three objects of each page come after them. */
const FIRST_PAGE = 4;

/** Text of any language, in the one form that keeps the file itself plain ASCII. */
function pdfText(text: string): string {
  let hex = 'FEFF';
  for (let i = 0; i < text.length; i++) {
    hex += text.charCodeAt(i).toString(16).padStart(4, '0');
  }
  return `<${hex}>`;
}

export function pdfOf(title: string, pages: readonly PdfPage[]): Blob {
  const parts: BlobPart[] = [];
  const starts: number[] = [];
  let size = 0;
  // Everything written as text is ASCII, so a character is a byte.
  const write = (text: string) => {
    parts.push(text);
    size += text.length;
  };
  const add = (body: string, stream?: Blob) => {
    starts.push(size);
    write(`${starts.length} 0 obj\n${body}\n`);
    if (stream) {
      write('stream\n');
      parts.push(stream);
      size += stream.size;
      write('\nendstream\n');
    }
    write('endobj\n');
  };

  write('%PDF-1.4\n');
  const kids = pages.map((_, i) => `${FIRST_PAGE + i * 3} 0 R`).join(' ');
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(`<< /Type /Pages /Count ${pages.length} /Kids [${kids}] >>`);
  add(`<< /Title ${pdfText(title)} /Producer (SlideZap) >>`);
  for (const { jpeg, width, height } of pages) {
    const own = starts.length + 1;
    const w = width * POINTS_PER_PIXEL;
    const h = height * POINTS_PER_PIXEL;
    const drawing = new Blob([`${w} 0 0 ${h} 0 0 cm /Im Do`]);
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${own + 1} 0 R ` +
        `/Resources << /XObject << /Im ${own + 2} 0 R >> >> >>`,
    );
    add(`<< /Length ${drawing.size} >>`, drawing);
    add(
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB ` +
        `/BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>`,
      jpeg,
    );
  }

  const table = size;
  const entries = starts.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('');
  write(`xref\n0 ${starts.length + 1}\n0000000000 65535 f \n${entries}`);
  write(`trailer\n<< /Size ${starts.length + 1} /Root 1 0 R /Info 3 0 R >>\n`);
  write(`startxref\n${table}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
