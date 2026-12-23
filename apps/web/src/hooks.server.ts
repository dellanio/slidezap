import type { Handle } from '@sveltejs/kit/hooks';
import { languageOf } from '#lib/site/language.ts';

/** `app.html` is Portuguese; a page built in another language has to say so in its HTML. */
export const handle: Handle = ({ event, resolve }) => {
  const language = languageOf(event.route.id);
  if (!language) return resolve(event);
  return resolve(event, {
    transformPageChunk: ({ html }) =>
      html.replace(/<html lang="[^"]*"/, `<html lang="${language}"`),
  });
};
