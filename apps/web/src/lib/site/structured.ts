import type { Locale } from '../i18n/detect.ts';
import type { Messages } from '../i18n/site/pt-BR.ts';
import { PAGES } from './addresses.ts';
import { questionsOf, stepsOf, type Question } from './content.ts';
import { pathOf, type Guide } from './guides/guide.ts';

const answers = (questions: Question[]) =>
  questions.map(({ question, answer }) => ({
    '@type': 'Question',
    name: question,
    acceptedAnswer: { '@type': 'Answer', text: answer },
  }));

/** The schema.org description of the site, only with what the home page also shows. */
export function structuredData(origin: string, t: Messages, locale: Locale): object {
  const home = `${origin}/`;
  const organization = { '@id': `${home}#organization` };
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${home}#website`,
        url: home,
        name: 'SlideZap',
        description: t.description,
        inLanguage: ['pt-BR', 'en'],
        publisher: organization,
      },
      {
        '@type': 'Organization',
        ...organization,
        name: 'SlideZap',
        url: home,
        logo: `${origin}/icon-512.png`,
      },
      {
        '@type': 'WebApplication',
        '@id': `${home}#app`,
        name: 'SlideZap',
        url: home,
        description: t.description,
        image: `${origin}/og.png`,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript',
        inLanguage: ['pt-BR', 'en'],
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'BRL' },
        featureList: stepsOf(t).map((step) => `${step.title}: ${step.text}`),
        publisher: organization,
      },
      {
        '@type': 'FAQPage',
        '@id': `${origin}${PAGES.home[locale]}#faq`,
        inLanguage: locale,
        mainEntity: answers(questionsOf(t)),
      },
    ],
  };
}

/** A guide: the text itself, where it stands in the site and the questions it answers. */
export function guideData(origin: string, guide: Guide): object {
  const home = `${origin}/`;
  const address = `${origin}${pathOf(guide)}`;
  const organization = {
    '@type': 'Organization',
    '@id': `${home}#organization`,
    name: 'SlideZap',
    url: home,
    logo: `${origin}/icon-512.png`,
  };
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': guide.kind === 'post' ? 'BlogPosting' : 'Article',
        '@id': `${address}#article`,
        mainEntityOfPage: address,
        headline: guide.heading,
        description: guide.description,
        image: `${origin}/og.png`,
        inLanguage: 'pt-BR',
        datePublished: guide.published,
        dateModified: guide.updated,
        author: organization,
        publisher: organization,
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${address}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'SlideZap', item: home },
          { '@type': 'ListItem', position: 2, name: guide.heading, item: address },
        ],
      },
      {
        '@type': 'FAQPage',
        '@id': `${address}#faq`,
        inLanguage: 'pt-BR',
        mainEntity: answers(guide.questions),
      },
    ],
  };
}

/** Safe inside a `<script>`: nothing in the data can close it. */
export const embedded = (data: object): string =>
  JSON.stringify(data).replaceAll('<', '\\u003c').replaceAll('&', '\\u0026');
