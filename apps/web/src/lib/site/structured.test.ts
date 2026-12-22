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
  it.each([ptBR, en])('describes a free web application and answers the shown questions', (t) => {
    const { '@graph': graph } = structuredData('https://slides.example', t) as { '@graph': Node[] };
    const node = (type: string) => graph.find((item) => item['@type'] === type);
    expect(new Set(graph.map((item) => item['@id'])).size).toBe(graph.length);
    expect(node('WebApplication')).toMatchObject({
      url: 'https://slides.example/',
      offers: { price: '0', priceCurrency: 'BRL' },
    });
    expect(node('Organization')).toMatchObject({ logo: 'https://slides.example/icon-512.png' });
    expect(node('FAQPage')?.['mainEntity']).toEqual(
      questionsOf(t).map(({ question, answer }) => ({
        '@type': 'Question',
        name: question,
        acceptedAnswer: { '@type': 'Answer', text: answer },
      })),
    );
  });

  it('cannot be closed from inside', () => {
    const data = { text: '</script><b> & more' };
    expect(embedded(data)).not.toMatch(/[<&]/);
    expect(JSON.parse(embedded(data))).toEqual(data);
  });
});
