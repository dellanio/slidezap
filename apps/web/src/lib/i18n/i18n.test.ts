import { ERROR_STATUS, REACTION_KINDS } from '@slidezap/protocol';
import { describe, expect, it } from 'vitest';
import { pickLocale } from './detect.ts';

type Tree = string | ((...args: never[]) => string) | { [key: string]: Tree };

const portuguese = import.meta.glob<Tree>('./*/pt-BR.ts', { eager: true, import: 'default' });
const english = import.meta.glob<Tree>('./*/en.ts', { eager: true, import: 'default' });

/** Every leaf as `path: kind`, with the number of parameters for functions. */
function shape(tree: Tree, path = ''): string[] {
  if (typeof tree === 'string') return [`${path}: text`];
  if (typeof tree === 'function') return [`${path}: function of ${tree.length}`];
  return Object.entries(tree)
    .flatMap(([key, value]) => shape(value, path ? `${path}.${key}` : key))
    .sort();
}

function texts(tree: Tree): string[] {
  if (typeof tree === 'string') return [tree];
  if (typeof tree === 'function') return [];
  return Object.values(tree).flatMap(texts);
}

const areas = Object.keys(portuguese).map((path) => path.split('/')[1] ?? '');

describe('messages', () => {
  it('has the expected areas, each in both languages', () => {
    expect(areas.sort()).toEqual([
      'audience',
      'card',
      'common',
      'errors',
      'panel',
      'remote',
      'screen',
      'site',
    ]);
    expect(Object.keys(english)).toHaveLength(areas.length);
  });

  it.each(areas)('%s: same keys and same parameters in English', (area) => {
    const pt = portuguese[`./${area}/pt-BR.ts`];
    const en = english[`./${area}/en.ts`];
    if (!pt || !en) throw new Error(`Missing messages for ${area}`);
    expect(shape(en)).toEqual(shape(pt));
    expect([...texts(pt), ...texts(en)].filter((text) => text.trim() === '')).toEqual([]);
  });

  it.each(['pt-BR', 'en'])('%s: translates every error code and reaction', (language) => {
    const set = language === 'pt-BR' ? portuguese : english;
    expect(Object.keys(set[`./errors/${language}.ts`] ?? {}).sort()).toEqual(
      Object.keys(ERROR_STATUS).sort(),
    );
    const common = set[`./common/${language}.ts`] as { reactions: Record<string, string> };
    expect(Object.keys(common.reactions).sort()).toEqual([...REACTION_KINDS].sort());
  });
});

describe('language choice', () => {
  it('follows the browser', () => {
    expect(pickLocale(null, ['pt-PT', 'en'])).toBe('pt-BR');
    expect(pickLocale(null, ['en-GB'])).toBe('en');
    expect(pickLocale(null, ['fr', 'pt-BR'])).toBe('pt-BR');
    expect(pickLocale(null, ['fr'])).toBe('en');
    expect(pickLocale(null, [])).toBe('pt-BR');
  });

  it('prefers the stored choice and ignores one it does not know', () => {
    expect(pickLocale('en', ['pt-BR'])).toBe('en');
    expect(pickLocale('es', ['pt-BR'])).toBe('pt-BR');
  });
});
