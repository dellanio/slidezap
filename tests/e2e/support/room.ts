/*
 * A live room for a test, opened the way the product opens one: a fresh account, a presentation
 * with its images, links and notes, the room and the two pairings. One account per room, since
 * an account has at most one room on air. Everything the specs need is in `TestRoom`.
 */
import type { APIRequestContext } from '@playwright/test';
import type { DeckPhoneResponse } from '../../../packages/protocol/src/api.ts';
import type { DeckPhone } from '../../../packages/protocol/src/phone.ts';
import { apiJson, newOwner, sha256, type AccountOptions, type Owner } from './account.ts';
import { slideArt } from './images.ts';

export interface TestLink {
  id: string;
  slide: number;
  label: string;
  url: string;
}

export interface DeckOptions {
  title?: string;
  slideTitles?: readonly string[];
  links?: readonly TestLink[];
  notes?: Record<string, string>;
  plannedMinutes?: number | null;
  theme?: 'ultravioleta' | 'escura';
  /** How the phones show it. Nothing is read from a file here. */
  phone?: DeckPhone;
  /** The audience may take the slides away after the talk. */
  download?: boolean;
  reactions?: readonly ('clap' | 'heart' | 'idea' | 'laugh' | 'wow' | 'fire')[];
}

export interface RoomOptions extends DeckOptions {
  author?: string | null;
}

export interface TestDeck {
  id: string;
  title: string;
  total: number;
  links: readonly TestLink[];
  titleOf(n: number): string;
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
  /** The id of the room in the API. */
  id: string;
  /** Who owns the room, to call the API or to sign in on the panel. */
  owner: Owner;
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

/** A presentation of this account, finished and ready to open a room. */
export async function prepareDeck(
  request: APIRequestContext,
  owner: Owner,
  options: DeckOptions = {},
): Promise<TestDeck> {
  const title = options.title ?? 'Cidades que respiram';
  const titles = options.slideTitles ?? SLIDE_TITLES.slice(0, 6);
  const links = (options.links ?? LINKS).filter((link) => link.slide <= titles.length);
  const slides = await slideArt(titles);

  const { deck } = await apiJson<{ deck: { id: string; rev: number } }>(
    request,
    owner,
    'POST',
    '/api/decks',
    {
      data: {
        title,
        slideCount: titles.length,
        plannedMinutes: options.plannedMinutes === undefined ? 20 : options.plannedMinutes,
        download: options.download ?? false,
      },
    },
  );
  const path = `/api/decks/${deck.id}`;
  await Promise.all(
    slides.flatMap(({ n, images }) =>
      images.map(({ size, base64 }) => {
        const data = Buffer.from(base64, 'base64');
        return apiJson(request, owner, 'PUT', `${path}/slides/${n}/${size}`, {
          data,
          headers: { 'content-type': 'image/webp', 'x-content-sha256': sha256(data) },
        });
      }),
    ),
  );
  await apiJson(request, owner, 'PATCH', path, {
    data: {
      rev: deck.rev,
      links: links.map((link) => ({ ...link, active: true })),
      notes: options.notes ?? {
        '1': 'Agradecer a quem organizou.',
        '2': 'Contar o caso da praça.',
      },
      settings: {
        theme: options.theme ?? 'ultravioleta',
        reactions: options.reactions ?? ['clap', 'heart', 'idea'],
      },
    },
  });
  await apiJson(request, owner, 'POST', `${path}/finish`, {
    data: { slides: slides.map(({ n, title, w, h }) => ({ n, title, w, h })) },
  });
  if (options.phone) {
    const { rev } = await apiJson<DeckPhoneResponse>(request, owner, 'GET', `${path}/phone`);
    await apiJson(request, owner, 'PUT', `${path}/phone`, { data: { rev, ...options.phone } });
  }
  return {
    id: deck.id,
    title,
    total: titles.length,
    links,
    titleOf: (n) => titles[n - 1] ?? '',
  };
}

export async function openTestRoom(
  request: APIRequestContext,
  options: RoomOptions = {},
  account: AccountOptions = {},
): Promise<TestRoom> {
  const owner = await newOwner(request, {
    name: options.author === undefined ? 'Marina Exemplo' : options.author,
    ...account,
  });
  return openRoomFor(request, owner, await prepareDeck(request, owner, options));
}

/** Puts a presentation of this account on air. */
export async function openRoomFor(
  request: APIRequestContext,
  owner: Owner,
  deck: TestDeck,
): Promise<TestRoom> {
  const { id, code, audienceUrl } = await apiJson<{
    id: string;
    code: string;
    audienceUrl: string;
  }>(request, owner, 'POST', '/api/rooms', { data: { deckId: deck.id } });
  const pair = <T>(kind: 'screen' | 'remote') =>
    apiJson<T>(request, owner, 'POST', `/api/rooms/${id}/pair`, { data: { kind } });
  const [{ pin }, { url }] = await Promise.all([
    pair<{ pin: string }>('screen'),
    pair<{ url: string }>('remote'),
  ]);
  return {
    id,
    owner,
    code,
    audienceUrl,
    screenPin: pin,
    remoteUrl: url,
    title: deck.title,
    total: deck.total,
    links: deck.links,
    titleOf: deck.titleOf,
  };
}
