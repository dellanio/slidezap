export async function sha256Hex(data: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await data.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Identifies a PDF file, so that an interrupted upload of the same file can be resumed. */
export function fingerprint(file: Blob): Promise<string> {
  return sha256Hex(file);
}
