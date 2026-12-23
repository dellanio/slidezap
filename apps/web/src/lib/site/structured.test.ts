import { describe, expect, it } from 'vitest';
import en from '../i18n/site/en.ts';
import ptBR from '../i18n/site/pt-BR.ts';
import { questionsOf } from './content.ts';
import { embedded, structuredData } from './structured.ts';

interface Node {
  '@type': string;
  '@id': string;
  [key: string]: unknown;
}

describe('structured data', () => {
  it.each([
    ['pt-BR', ptBR, 'https://slides.example/#faq'],
    ['en', en, 'https://slides.example/en#faq'],
  ] as const)(
    '%s: describes a free web application and answers the questions',
    (locale, t, faq) => {
      const data = structuredData('https://slides.example', t, locale) as { '@graph': Node[] };
      const { '@graph': graph } = data;
      const node = (type: string) => graph.find((item) => item['@type'] === type);
      expect(new Set(graph.map((item) => item['@id'])).size).toBe(graph.length);
      expect(node('WebApplication')).toMatchObject({
        url: 'https://slides.example/',
        offers: { price: '0', priceCurrency: 'BRL' },
      });
      expect(node('Organization')).toMatchObject({ logo: 'https://slides.example/icon-512.png' });
      // One site and one application, whose questions are answered on a page per language.
      expect(node('WebSite')).toMatchObject({ url: 'https://slides.example/' });
      expect(node('FAQPage')).toMatchObject({ '@id': faq, inLanguage: locale });
      expect(node('FAQPage')?.['mainEntity']).toEqual(
        questionsOf(t).map(({ question, answer }) => ({
          '@type': 'Question',
          name: question,
          acceptedAnswer: { '@type': 'Answer', text: answer },
        })),
      );
    },
  );

  it('cannot be closed from inside', () => {
    const data = { text: '</script><b> & more' };
    expect(embedded(data)).not.toMatch(/[<&]/);
    expect(JSON.parse(embedded(data))).toEqual(data);
  });
});
