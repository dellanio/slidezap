import type { Messages } from './pt-BR.ts';

const en: Messages = {
  invalid_input: 'Something was not accepted. Check the fields and try again.',
  unauthenticated: 'Your session ended. Sign in again to continue.',
  email_not_verified: 'Your e-mail is not confirmed yet. Open the link we sent and try again.',
  waitlist: 'Your account is on the waiting list. Wait for the invitation to continue.',
  check_failed: 'The check was not accepted. Try again.',
  blocked: 'This account was blocked. Contact whoever runs this site.',
  forbidden: 'You do not have access to this. Sign in with the right account and try again.',
  not_found: 'We could not find that. Check the address or the code.',
  conflict: 'This changed somewhere else. Reload the page and try again.',
  deck_limit: 'You already have the most presentations allowed. Delete one to upload another.',
  room_already_live: 'A room is already live. End it before opening another.',
  images_missing: 'Some slide images are missing. Pick the same PDF to finish the upload.',
  gone: 'This is no longer online. Go back to the start.',
  account_deleting: 'This account is being deleted and can no longer be used.',
  too_large: 'The file is over the size limit. Make the PDF smaller and upload it again.',
  unsupported_media: 'This file type is not accepted. Upload a PDF.',
  pin_invalid: 'Wrong PIN. Check the number on the presenter screen.',
  pin_expired: 'The PIN expired. Create a new one on the presenter screen.',
  rate_limited: 'Too many attempts. Wait a minute and try again.',
  rooms_day_limit: 'You reached the room limit for today. Try again tomorrow.',
  internal: 'Something failed on our side. Try again in a moment.',
  quota_reached: "Today's free limit is used up. New rooms come back at 9 pm Brasília time.",
  unavailable: 'The service is offline for a moment. Try again shortly.',
};

export default en;
