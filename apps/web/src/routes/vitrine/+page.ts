import { error } from '@sveltejs/kit';

export const ssr = false;

/** The component gallery exists in development only. */
export function load() {
  if (!import.meta.env.DEV) error(404);
}
