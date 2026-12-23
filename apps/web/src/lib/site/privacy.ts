import type { Document, Messages } from '../i18n/site/legal/pt-BR.ts';

/** The privacy policy, with what changes on a site that counts visits. */
export function privacyOf(t: Messages, countsVisits: boolean): Document {
  if (!countsVisits) return t.privacy;
  const { intro, noOtherCookies, otherCookies, section: visits } = t.visits;
  return {
    ...t.privacy,
    intro,
    sections: t.privacy.sections.flatMap((section) => {
      const list = section.list?.map((item) => item.replace(noOtherCookies, otherCookies));
      const cookies = section.list?.some((item) => item.includes(noOtherCookies));
      return [list ? { ...section, list } : section, ...(cookies ? [visits] : [])];
    }),
  };
}
