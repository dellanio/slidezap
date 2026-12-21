import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Botao from './Botao.svelte';
import Campo from './Campo.svelte';
import Chave from './Chave.svelte';
import { formatElapsed, pace } from './cronometro.ts';
import Icone from './Icone.svelte';
import { ICONS } from './icons.ts';
import { MIN_SHARE, pollShares } from './placar.ts';
import Placar from './Placar.svelte';
import { QR_MARGIN, qrPath } from './qr.ts';
import Qr from './Qr.svelte';
import { REACTION_ICONS } from './reactions.ts';
import Slide from './Slide.svelte';

const text = (content: string) => createRawSnippet(() => ({ render: () => content }));
const minutes = (value: number) => value * 60_000;

describe('scoreboard', () => {
  it('follows the proportion of the votes', () => {
    expect(pollShares(3, 1)).toEqual([0.75, 0.25]);
    expect(pollShares(1, 1)).toEqual([0.5, 0.5]);
  });

  it('splits evenly with no votes', () => {
    expect(pollShares(0, 0)).toEqual([0.5, 0.5]);
  });

  it('keeps a minimum width so the number fits', () => {
    expect(pollShares(500, 0)).toEqual([1 - MIN_SHARE, expect.closeTo(MIN_SHARE)]);
    expect(pollShares(0, 500)).toEqual([MIN_SHARE, 1 - MIN_SHARE]);
  });

  it('always writes the word and the number of both sides, with an icon', () => {
    const { body } = render(Placar, { props: { concordo: 86, discordo: 31 } });
    for (const part of ['Concordo', '86', 'Discordo', '31']) expect(body).toContain(part);
    expect(body.match(/<svg/g)).toHaveLength(2);
  });
});

describe('timer', () => {
  it('formats minutes and seconds', () => {
    expect(formatElapsed(0)).toBe('00:00');
    expect(formatElapsed(minutes(18) + 24_999)).toBe('18:24');
    expect(formatElapsed(minutes(75))).toBe('75:00');
    expect(formatElapsed(-500)).toBe('00:00');
  });

  // 40 minutes over 20 slides: slide 10 runs from minute 18 to minute 20.
  it.each([
    [minutes(19), 'onTime', 0],
    [minutes(17.5), 'onTime', 0],
    [minutes(16), 'ahead', 2],
    [minutes(23.5), 'behind', 3],
  ])('compares %i ms with the window of the slide', (elapsed, status, difference) => {
    expect(pace(elapsed, 40, 10, 20)).toEqual({ status, minutes: difference });
  });

  it('says nothing without a planned time or slides', () => {
    expect(pace(minutes(1), null, 1, 10)).toBeNull();
    expect(pace(minutes(1), 40, 1, 0)).toBeNull();
  });
});

describe('QR code', () => {
  it('keeps a quiet zone around the modules', () => {
    const { size, d } = qrPath('https://slidezap.example/j/K7QM');
    const points = [...d.matchAll(/M(\d+) (\d+)h/g)].map(([, x, y]) => [Number(x), Number(y)]);
    expect(Math.min(...points.flat())).toBe(QR_MARGIN);
    expect(Math.max(...points.flat())).toBe(size - QR_MARGIN - 1);
  });

  it('is black on white, never in theme colours, and has an accessible name', () => {
    const { body } = render(Qr, { props: { texto: 'K7QM', rotulo: 'QR da sala' } });
    expect(body).toContain('fill="#fff"');
    expect(body).toContain('fill="#000"');
    expect(body).not.toContain('var(--');
    expect(body).toContain('aria-label="QR da sala"');
  });
});

describe('slide', () => {
  it('reserves the ratio and shows number and title while there is no image', () => {
    const { body } = render(Slide, {
      props: { numero: 7, titulo: 'Sombra', largura: 1024, altura: 768 },
    });
    expect(body).toContain('aspect-ratio: 1024 / 768');
    expect(body).toContain('Slide 7');
    expect(body).toContain('Sombra');
    expect(body).not.toContain('<img');
  });

  it('asks for the small image, and for the large one only when told to', () => {
    const props = { numero: 1, titulo: 'Capa', src: '/img/small', srcGrande: '/img/large' };
    expect(render(Slide, { props }).body).toContain('src="/img/small"');
    expect(render(Slide, { props }).body).not.toContain('/img/large');
    expect(render(Slide, { props: { ...props, grande: true } }).body).toContain('src="/img/large"');
  });

  it('leaves no inline handler for the content security policy to block', () => {
    const { body } = render(Slide, { props: { numero: 1, titulo: 'Capa', src: '/img/small' } });
    expect(body).not.toMatch(/\son[a-z]+=/);
  });
});

describe('controls', () => {
  it('renders a button, or a link when it has a destination', () => {
    expect(render(Botao, { props: { children: text('Ir') } }).body).toContain('<button');
    const link = render(Botao, { props: { href: '/entrar', children: text('Ir') } }).body;
    expect(link).toContain('<a');
    expect(link).toContain('href="/entrar"');
  });

  it('takes the destination away from a disabled link', () => {
    const { body } = render(Botao, {
      props: { href: '/entrar', disabled: true, children: text('Ir') },
    });
    expect(body).not.toContain('href=');
    expect(body).toContain('aria-disabled="true"');
  });

  it('writes the state of a switch and keeps the word out of its name', () => {
    const off = render(Chave, { props: { rotulo: 'Link' } }).body;
    expect(off).toContain('role="switch"');
    expect(off).toMatch(/aria-hidden="true">Desligado</);
    expect(render(Chave, { props: { rotulo: 'Link', ligada: true } }).body).toContain('>Ligado<');
  });

  it('ties the label and the error to the field', () => {
    const { body } = render(Campo, { props: { rotulo: 'Código', erro: 'Confira no telão.' } });
    const id = /<input[^>]*\sid="([^"]+)"/.exec(body)?.[1];
    expect(body).toContain(`for="${id}"`);
    expect(body).toContain(`aria-describedby="${id}-erro"`);
    expect(body).toContain('aria-invalid="true"');
  });

  it('hides decorative icons and names the ones that stand alone', () => {
    expect(render(Icone, { props: { nome: 'x' } }).body).toContain('aria-hidden="true"');
    const named = render(Icone, { props: { nome: 'x', rotulo: 'Fechar' } }).body;
    expect(named).toContain('aria-label="Fechar"');
    expect(named).not.toContain('aria-hidden');
  });

  it('has a drawing for every reaction', () => {
    for (const name of Object.values(REACTION_ICONS)) expect(ICONS[name]).toBeTruthy();
  });
});
