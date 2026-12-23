import type { PublicState } from '@slidezap/protocol';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { Phase, RoomClient } from '#lib/rt/types.ts';
import Audience from './Audience.svelte';
import { copyText } from './copy.ts';
import {
  codeFromPath,
  dayAndMonth,
  groupLinks,
  linksAsText,
  screenFor,
  slideImage,
  slidesToTake,
  step,
  viewedSlide,
  zoomNews,
} from './view.ts';

const slide = (n: number, title: string, hash: string | null = `h${n}`) => ({
  n,
  title,
  w: 1280,
  h: 720,
  h1280: hash,
  h1920: hash,
});

const link = (id: string, slideNumber: number, label: string) => ({
  id,
  slide: slideNumber,
  label,
  url: `https://exemplo.org.br/${id}`,
});

function room(patch: Partial<PublicState> = {}): PublicState {
  return {
    status: 'live',
    code: 'K7QM',
    deckId: 'deck1',
    title: 'Cidades que esfriam',
    author: 'Marina Couto',
    theme: 'ultravioleta',
    reactions: ['clap', 'heart', 'idea'],
    slide: 3,
    maxSlideReached: 3,
    shareOn: true,
    blackout: false,
    slides: [slide(1, 'Capa'), slide(2, 'Calor'), slide(3, 'Sombra')],
    links: [link('mapa', 2, 'Mapa de calor'), link('manual', 3, 'Manual de arborização')],
    poll: null,
    linksUntil: null,
    ...patch,
  };
}

function fake(
  phase: Phase,
  state: PublicState | null,
  myVote: RoomClient<'audience'>['myVote'] = null,
): RoomClient<'audience'> {
  return {
    phase,
    state,
    myVote,
    metrics: null,
    now: () => 0,
    send: () => true,
    on: () => () => {},
    start: () => {},
    stop: () => {},
  };
}

/** The markup without the hydration comments of the server renderer. */
const page = (client: RoomClient<'audience'> | null) =>
  render(Audience, { props: { client } }).body.replace(/<!--.*?-->/g, '');

describe('audience decisions', () => {
  it('reads the code of the address, in either case', () => {
    expect(codeFromPath('/j/K7QM')).toBe('K7QM');
    expect(codeFromPath('/j/k7qm/')).toBe('K7QM');
    for (const bad of ['/j/', '/j/K7Q', '/j/K0QM', '/j/K7QMM']) {
      expect(codeFromPath(bad), bad).toBeNull();
    }
  });

  it('picks the screen from the phase and the room', () => {
    expect(screenFor('connecting', null)).toBe('loading');
    expect(screenFor('reconnecting', null)).toBe('loading');
    expect(screenFor('reconnecting', room())).toBe('live');
    expect(screenFor('crowded', null)).toBe('crowded');
    expect(screenFor('crowded', room())).toBe('live');
    expect(screenFor('live', room({ poll: { id: 1, slide: 3, open: true, up: 0, down: 0 } }))).toBe(
      'poll',
    );
    expect(screenFor('ended', room())).toBe('links');
    expect(screenFor('live', room({ status: 'ended' }))).toBe('links');
    expect(screenFor('ended', null)).toBe('loading');
    expect(screenFor('full', room())).toBe('full');
    expect(screenFor('gone', room())).toBe('gone');
    expect(screenFor('notFound', null)).toBe('notFound');
    expect(screenFor('replaced', null)).toBe('refused');
  });

  it('steps back and forth inside what was shown, and follows again at the live slide', () => {
    const state = room({ slide: 2 });
    expect(step(state, null, -1)).toBe(1);
    expect(step(state, 1, -1)).toBe(1);
    expect(step(state, 1, 1)).toBeNull();
    expect(step(state, null, 1)).toBe(3);
    expect(step(state, 3, 1)).toBe(3);
    expect(viewedSlide(state, null)?.title).toBe('Calor');
    expect(viewedSlide(state, 1)?.title).toBe('Capa');
    expect(viewedSlide(state, 40)?.title).toBe('Sombra');
  });

  it('takes an image from the socket, waits for it, or asks over HTTP', () => {
    const state = room();
    const current = slide(3, 'Sombra');
    const urls = new Map([['h3', 'blob:3']]);
    expect(slideImage(state, current)).toBe('/img/deck1/h3');
    expect(slideImage(state, current, { urls, awaited: null })).toBe('blob:3');
    expect(slideImage(state, current, { urls: new Map(), awaited: 'h3' })).toBeNull();
    expect(slideImage(state, slide(2, 'Calor'), { urls, awaited: 'h3' })).toBe('/img/deck1/h2');
    expect(slideImage(state, slide(3, 'Sombra', null), { urls, awaited: null })).toBeNull();
  });

  it('lets go of the slides that were shown, and only when the presenter allows it', () => {
    const slides = [slide(1, 'Capa'), slide(2, 'Calor', null), slide(3, 'Sombra')];
    const over = room({ status: 'ended', download: true, slides });
    // Slide 2 went by while the presenter kept the image from the phones.
    expect(slidesToTake(over).map(({ n }) => n)).toEqual([1, 3]);
    expect(slidesToTake(room({ status: 'ended', slides }))).toEqual([]);
  });

  it('writes the date short and the links as plain text', () => {
    expect(dayAndMonth(Date.UTC(2026, 11, 28, 12), 'pt-BR')).toEqual({ day: '28', month: 'dez' });
    expect(dayAndMonth(Date.UTC(2026, 11, 28, 12), 'en')).toEqual({ day: '28', month: 'Dec' });
    expect(linksAsText(room().links)).toBe(
      'Mapa de calor\nhttps://exemplo.org.br/mapa\n\nManual de arborização\nhttps://exemplo.org.br/manual',
    );
  });
});

describe('links, reactions and the enlarged slide', () => {
  it('puts the links of the slide in hand apart and groups the others by slide', () => {
    const state = room({
      links: [link('c', 3, 'C'), link('a', 2, 'A'), link('b', 1, 'B'), link('d', 2, 'D')],
    });
    const groups = groupLinks(state, 3);
    expect(groups.here.map((each) => each.id)).toEqual(['c']);
    expect(
      groups.others.map((group) => [group.slide, group.title, group.links.map((each) => each.id)]),
    ).toEqual([
      [1, 'Capa', ['b']],
      [2, 'Calor', ['a', 'd']],
    ]);
    expect(groupLinks(state, null).here).toEqual([]);
    expect(groupLinks(state, null).others).toHaveLength(3);
  });

  it('says whether the clipboard took the text', async () => {
    const written: string[] = [];
    const clipboard = { writeText: async (text: string) => void written.push(text) };
    await expect(copyText('https://example.org', clipboard)).resolves.toBe(true);
    expect(written).toEqual(['https://example.org']);
    const refused = { writeText: () => Promise.reject(new Error('NotAllowedError')) };
    await expect(copyText('x', refused)).resolves.toBe(false);
    await expect(copyText('x', undefined)).resolves.toBe(false);
  });

  it('tells the enlarged slide what happened since it was opened', () => {
    const opened = { slide: 3, live: 3, poll: null };
    expect(zoomNews(room(), opened)).toBeNull();
    expect(zoomNews(room({ slide: 4 }), opened)).toBe('slide');
    // Enlarged while looking back: the presenter staying put is not news.
    expect(zoomNews(room(), { slide: 1, live: 3, poll: null })).toBeNull();
    const poll = { id: 2, slide: 3, open: true, up: 0, down: 0 };
    expect(zoomNews(room({ slide: 4, poll }), opened)).toBe('poll');
    expect(zoomNews(room({ poll }), { ...opened, poll: 2 })).toBeNull();
    expect(zoomNews(room({ poll: { ...poll, open: false } }), opened)).toBeNull();
  });
});

describe('audience screens', () => {
  it('loading', () => {
    expect(page(fake('connecting', null))).toContain('Entrando na sala');
    expect(page(fake('reconnecting', null))).toContain('Tentando de novo');
  });

  it('live: slide, title, links of the slide, all links and reactions, in that order', () => {
    const body = page(fake('live', room()));
    const order = [
      'src="/img/deck1/h3"',
      'Slide 3</span> Sombra',
      'Slide anterior',
      'Links deste slide',
      'Links de outros slides',
      'Reagir',
    ].map((text) => body.indexOf(text));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(body).toContain('Ao vivo');
    expect(body).not.toContain('Voltar ao vivo');
    expect(body).not.toContain('Próximo slide');
    expect(body).toContain('aria-live="polite"');
  });

  it('opens links in a new tab without handing over the page, with their domain', () => {
    const body = page(fake('live', room()));
    expect(body).toContain('href="https://exemplo.org.br/manual"');
    expect(body).toContain('rel="noopener noreferrer"');
    expect(body).toContain('target="_blank"');
    expect(body).toContain('>exemplo.org.br<');
  });

  it('never makes a link of an address that is not from the web', () => {
    const bad = { id: 'x', slide: 1, label: 'Ruim', url: 'javascript:alert(1)' };
    expect(page(fake('live', room({ links: [bad] })))).not.toContain('javascript:');
  });

  it('shows the image that came over the socket, on every screen that has one', () => {
    const urls = new Map([
      ['h1', 'blob:cover'],
      ['h3', 'blob:current'],
    ]);
    const pushed = { urls, awaited: null };
    const poll = { id: 4, slide: 3, open: true, up: 0, down: 0 };
    for (const [client, address] of [
      [fake('live', room()), 'blob:current'],
      [fake('live', room({ poll })), 'blob:current'],
      [fake('ended', room({ status: 'ended' })), 'blob:cover'],
    ] as const) {
      const body = page({ ...client, pushed });
      expect(body).toContain(`src="${address}"`);
      expect(body).not.toContain('src="/img/');
    }
  });

  it('shows number and title, without an image, for a paused slide', () => {
    const paused = room({ shareOn: false, slides: [slide(3, 'Sombra', null)] });
    const body = page(fake('live', paused));
    expect(body).not.toContain('<img');
    expect(body).toContain('O apresentador pausou a imagem.');
    expect(body).toContain('Sombra');
  });

  it('shows black, and says why, while the presenter blacks out the screen', () => {
    const dark = { blackout: true, slides: [slide(3, 'Sombra', null)] };
    const poll = { id: 4, slide: 3, open: true, up: 0, down: 0 };
    for (const body of [
      page(fake('live', room(dark))),
      page(fake('live', room({ ...dark, shareOn: false }))),
      page(fake('live', room({ ...dark, poll }))),
    ]) {
      expect(body).toContain('class="slide preto');
      expect(body).not.toContain('<img');
      expect(body).toContain('O apresentador apagou a tela.');
      expect(body).not.toContain('O apresentador pausou a imagem.');
    }
    // Everything else goes on.
    const live = page(fake('live', room(dark)));
    expect(live).toContain('Sombra');
    expect(live).toContain('Manual de arborização');
    expect(live).not.toContain('disabled');
    expect(page(fake('live', room()))).not.toContain('preto');
  });

  it('keeps the content and says so while reconnecting or on the slow path', () => {
    const lost = page(fake('reconnecting', room()));
    expect(lost).toContain('Sem conexão');
    expect(lost).toContain('Manual de arborização');
    expect(lost).toContain('disabled');
    expect(lost).not.toContain('Ao vivo');
    expect(page(fake('http', room()))).toContain('a cada 20 segundos');
    expect(page(fake('crowded', room()))).toContain('rede do celular');
    expect(page(fake('crowded', null))).toContain('rede do celular');
  });

  it('open poll: both sides with numbers, the chosen one framed and confirmed', () => {
    const poll = { id: 4, slide: 3, open: true, up: 86, down: 31 };
    const before = page(fake('live', room({ poll })));
    for (const text of ['Votação aberta', 'Concordo', '86', 'Discordo', '31', 'Toque em uma']) {
      expect(before, text).toContain(text);
    }
    expect(before).not.toContain('Reagir');
    const after = page(fake('live', room({ poll }), { pollId: 4, choice: 'up' }));
    expect(after).toContain('Seu voto foi enviado. Dá para trocar até a votação fechar.');
    expect(after).toMatch(/class="up[^"]*"[^>]*aria-pressed="true"/);
    // A vote in an earlier poll says nothing about this one.
    const stale = page(fake('live', room({ poll }), { pollId: 3, choice: 'up' }));
    // The footer also has a pressed button, so only the two sides are looked at.
    expect(stale).not.toMatch(/class="(up|down) [^>]*aria-pressed="true"/);
  });

  it('ended: the links page, with its date and the ways to take them', () => {
    const body = page(
      fake('ended', room({ status: 'ended', linksUntil: Date.UTC(2026, 11, 28, 12) })),
    );
    for (const text of [
      'Links da palestra',
      'Cidades que esfriam, com Marina Couto',
      'No ar até 28 dez',
      'Mapa de calor',
      'Copiar todos',
      'Feito com SlideZap',
      'src="/img/deck1/h1"',
    ]) {
      expect(body, text).toContain(text);
    }
    expect(body).not.toContain('Reagir');
  });

  it('ended without links says so and offers nothing to copy', () => {
    const body = page(fake('ended', room({ status: 'ended', links: [] })));
    expect(body).toContain('Esta palestra não teve links.');
    expect(body).not.toContain('Copiar todos');
  });

  it('ended with the permission of the presenter: the slides can be taken, links or not', () => {
    const over = { status: 'ended', download: true } as const;
    for (const links of [room().links, []]) {
      expect(page(fake('ended', room({ ...over, links })))).toContain('Baixar os slides em PDF');
    }
    const hidden = [slide(1, 'Capa', null)];
    for (const body of [
      page(fake('ended', room({ status: 'ended' }))),
      page(fake('ended', room({ ...over, slides: hidden }))),
      page(fake('live', room())),
    ]) {
      expect(body).not.toContain('Baixar');
    }
  });

  it('full: the links released so far, without reactions or vote', () => {
    const poll = { id: 1, slide: 3, open: true, up: 1, down: 0 };
    const body = page(fake('full', room({ poll })));
    expect(body).toContain('Sala cheia');
    expect(body).toContain('Mapa de calor');
    expect(body).not.toContain('Reagir');
    expect(body).not.toContain('Concordo');
  });

  it('missing, expired and unusable rooms say what to do', () => {
    const missing = 'Não achamos essa sala. Confira o código no telão.';
    expect(page(fake('notFound', null))).toContain(missing);
    // An address without a valid code never opens a connection.
    expect(page(null)).toContain(missing);
    expect(page(fake('gone', null))).toContain('Esta palestra já saiu do ar.');
    expect(page(fake('unauthorized', null))).toContain('Recarregue a página');
  });
});
