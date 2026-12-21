/** `POST /api/pair`: trades the PIN or the QR secret for the room cookie. */
import { ERROR_STATUS, type ErrorCode, type PairRequest } from '@slidezap/protocol';

export type PairResult = { ok: true } | { ok: false; error: ErrorCode | 'network' };

const TIMEOUT_MS = 10_000;

function errorCode(body: unknown): ErrorCode {
  const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
  return typeof code === 'string' && Object.hasOwn(ERROR_STATUS, code)
    ? (code as ErrorCode)
    : 'internal';
}

export async function pair(
  request: PairRequest,
  send: typeof fetch = (input, init) => fetch(input, init),
): Promise<PairResult> {
  let response: Response;
  try {
    response = await send('/api/pair', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout?.(TIMEOUT_MS),
    });
  } catch {
    return { ok: false, error: 'network' };
  }
  if (response.ok) return { ok: true };
  const body: unknown = await response.json().catch(() => null);
  return { ok: false, error: errorCode(body) };
}
