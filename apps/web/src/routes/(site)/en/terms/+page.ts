import { common } from '#lib/i18n/common/index.ts';
import { loadEnglish } from '#lib/i18n/english.ts';
import { site } from '#lib/i18n/site/index.ts';
import { legal } from '#lib/i18n/site/legal/index.ts';

export const prerender = true;
export const load = () => loadEnglish(common, site, legal);
