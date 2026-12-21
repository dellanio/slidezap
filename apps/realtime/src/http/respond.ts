import { ERROR_STATUS, type ErrorBody, type ErrorCode } from '@slidezap/protocol';

export function json<T>(body: T, status = 200): Response {
  return Response.json(body, { status });
}

/** `message` is for diagnosis only: never put personal data or internal detail in it. */
export function errorResponse(code: ErrorCode, message: string = code): Response {
  return json<ErrorBody>({ error: { code, message } }, ERROR_STATUS[code]);
}

/** Thrown by handlers; the router turns it into an error response. */
export class HttpError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string = code) {
    super(message);
    this.name = 'HttpError';
    this.code = code;
  }
}
