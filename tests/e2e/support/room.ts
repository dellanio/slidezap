/*
 * A live room for a test. Everything the specs need is in `TestRoom`; how the room comes to
 * exist is confined to `createRoom`, so that rooms opened from real accounts can replace it.
 */
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext } from '@playwright/test';
import { slideArt, type SlideArt } from './images.ts';

export interface TestLink {
  id: string;
  slide: number;
  label: string;
  url: string;
}

export interface RoomOptions {
  title?: string;
  author?: string | null;
  slideTitles?: readonly string[];
  links?: readonly TestLink[];
  notes?: Record<string, string>;
  plannedMinutes?: number | null;
}

export interface TestRoom {
  code: string;
  audienceUrl: string;
  /** Six digits typed on the big screen. Single use. */
  screenPin: string;
  /** What the QR of the remote holds. Single use. */
  remoteUrl: string;
  title: string;
  total: number;
  links: readonly TestLink[];
  titleOf(n: number): string;
}

export const SLIDE_TITLES: readonly string[] = [
  'Cidades que respiram',
  'Onde falta sombra',
  'A rua como sala',
  'Água que volta ao chão',
  'Calçadas largas',
  'Mapa do calor',
  'Árvores de bairro',
  'Ônibus no horário',
  'Praça de bolso',
  'Telhados verdes',
  'Quem decide',
  'Próximos passos',
];

export const LINKS: readonly TestLink[] = [
  { id: 'guia', slide: 2, label: 'Guia de arborização', url: 'https://example.org/arborizacao' },
  { id: 'mapa', slide: 3, label: 'Mapa aberto do calor', url: 'https://example.com/mapa-do-calor' },
  { id: 'ata', slide: 3, label: 'Ata da oficina', url: 'https://example.net/ata?ano=2026' },
];

interface Created {
  code: string;
  audienceUrl: string;
  screenPin: string;
  remoteUrl: string;
}

interface Input {
  title: string;
  author: string | null;
  plannedMinutes: number | null;
  slides: readonly SlideArt[];
  links: readonly TestLink[];
  notes: Record<string, string>;
}

/** The only function that knows about the room route of the emulators. */
async function createRoom(request: APIRequestContext, input: Input): Promise<Created> {
  const response = await request.post('/api/dev/rooms', {
    data: {
      deck: {
        deckId: `deck-${randomUUID()}`,
        title: input.title,
        author: input.author,
        plannedMinutes: input.plannedMinutes,
        theme: 'ultravioleta',
        reactions: ['clap', 'heart', 'idea'],
        slides: input.slides.map(({ n, title, w, h, images }) => {
          const [small, large] = images;
          return { n, title, w, h, h1280: small?.hash, h1920: large?.hash };
        }),
        links: input.links,
        notes: input.notes,
      },
      images: input.slides.flatMap(({ n, images }) => images.map((image) => ({ n, ...image }))),
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()) as Created;
}

export async function openTestRoom(
  request: APIRequestContext,
  options: RoomOptions = {},
): Promise<TestRoom> {
  const title = options.title ?? 'Cidades que respiram';
  const titles = options.slideTitles ?? SLIDE_TITLES.slice(0, 6);
  const links = options.links ?? LINKS;
  const created = await createRoom(request, {
    title,
    author: options.author === undefined ? 'Marina Exemplo' : options.author,
    plannedMinutes: options.plannedMinutes === undefined ? 20 : options.plannedMinutes,
    slides: await slideArt(titles),
    links,
    notes: options.notes ?? { '1': 'Agradecer a quem organizou.', '2': 'Contar o caso da praça.' },
  });
  return {
    ...created,
    title,
    total: titles.length,
    links,
    titleOf: (n) => titles[n - 1] ?? '',
  };
}
