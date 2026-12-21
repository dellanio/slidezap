import { LIMITS } from '@slidezap/protocol';
import * as v from 'valibot';
import { HttpError } from './respond.js';

/** Reads at most `limit` bytes. Counts what actually arrives, never trusting `Content-Length`. */
export async function readBytes(request: Request, limit: number): Promise<ArrayBuffer> {
  if (!request.body) return new ArrayBuffer(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new HttpError('too_large', 'request body is too large');
    }
    chunks.push(value);
  }
  return new Blob(chunks).arrayBuffer();
}

export async function readJson<TSchema extends v.GenericSchema>(
  request: Request,
  schema: TSchema,
  limit: number = LIMITS.jsonBodyBytes,
): Promise<v.InferOutput<TSchema>> {
  const text = new TextDecoder().decode(await readBytes(request, limit));
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new HttpError('invalid_input', 'body is not valid JSON');
  }
  const result = v.safeParse(schema, data);
  if (!result.success) {
    throw new HttpError('invalid_input', 'body does not match the expected shape');
  }
  return result.output;
}
