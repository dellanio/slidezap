/** Error codes of the HTTP API and the status each one travels with. */
export const ERROR_STATUS = {
  invalid_input: 400,
  unauthenticated: 401,
  email_not_verified: 403,
  waitlist: 403,
  check_failed: 403,
  blocked: 403,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  deck_limit: 409,
  room_already_live: 409,
  images_missing: 409,
  gone: 410,
  account_deleting: 410,
  too_large: 413,
  unsupported_media: 415,
  pin_invalid: 422,
  pin_expired: 422,
  rate_limited: 429,
  rooms_day_limit: 429,
  internal: 500,
  quota_reached: 503,
  unavailable: 503,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

export interface ErrorBody {
  error: { code: ErrorCode; message: string };
}
