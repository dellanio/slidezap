import { startVisits } from './visits.ts';

/** Written by `scripts/postbuild.mjs`, on sites built with `PUBLIC_ANALYTICS_ID`. */
declare const __ANALYTICS_ID__: string;

startVisits(__ANALYTICS_ID__);
