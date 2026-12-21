import { encode } from 'uqr';

/** Quiet zone around the code, in modules: what camera readers expect. */
export const QR_MARGIN = 4;

/** One SVG path with a 1×1 square per dark module; `size` includes the quiet zone. */
export function qrPath(text: string): { size: number; d: string } {
  const { data, size } = encode(text, { border: QR_MARGIN, ecc: 'M' });
  let d = '';
  data.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) d += `M${x} ${y}h1v1h-1z`;
    });
  });
  return { size, d };
}
