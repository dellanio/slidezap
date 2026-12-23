import { audience } from '#lib/i18n/audience/index.ts';
import { common } from '#lib/i18n/common/index.ts';
import { loadEnglish } from '#lib/i18n/english.ts';
import { remote } from '#lib/i18n/remote/index.ts';
import { site } from '#lib/i18n/site/index.ts';

export const prerender = true;

/** What the page draws before any lazy import. */
export const load = () => loadEnglish(common, site, audience, remote);
