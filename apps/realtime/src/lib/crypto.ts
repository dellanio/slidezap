const encoder = new TextEncoder();

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(length));
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(data: string | ArrayBuffer | ArrayBufferView): Promise<string> {
  const bytes = typeof data === 'string' ? encoder.encode(data) : data;
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
}

/** Name of a slide image: the first 128 bits of the SHA-256 of its bytes. */
export async function imageHash(data: ArrayBuffer | ArrayBufferView): Promise<string> {
  return (await sha256Hex(data)).slice(0, 32);
}

/** Constant time for inputs of the same length. Meant for hashes, whose length is public. */
export function safeEqual(a: string, b: string): boolean {
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  return left.byteLength === right.byteLength && crypto.subtle.timingSafeEqual(left, right);
}

const PIN_VALUES = 1_000_000;
/** Draws from here up would favour the lower PINs, so they are redrawn. */
const PIN_DRAW_LIMIT = 2 ** 32 - (2 ** 32 % PIN_VALUES);

export function randomPin(draw: () => number = randomUint32): string {
  let value = draw();
  while (value >= PIN_DRAW_LIMIT) value = draw();
  return String(value % PIN_VALUES).padStart(6, '0');
}

function randomUint32(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] as number;
}

/** 256 random bits in base64url. */
export function randomSecret(): string {
  return btoa(String.fromCharCode(...randomBytes(32)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}
