/** Pictures of the product itself, with made-up data. */
import type { Picture } from './guide.ts';

export const pictures = {
  bigScreen: {
    file: 'telao.webp',
    width: 1280,
    height: 720,
    alt: 'O telão com um slide, o QR da sala, reações e uma votação com 86 votos em Concordo e 31 em Discordo.',
    caption:
      'O telão durante uma votação, com dados de exemplo. O placar e o QR não cobrem o slide.',
  },
  audience: {
    file: 'plateia.webp',
    width: 390,
    height: 844,
    alt: 'A página da plateia no celular, com o slide no alto e os botões Concordo e Discordo.',
    caption: 'O celular da plateia com a votação aberta, com dados de exemplo.',
  },
  remote: {
    file: 'controle.webp',
    width: 390,
    height: 844,
    alt: 'O controle no celular de quem apresenta: slide atual, próximo slide, notas, cronômetro e os botões Voltar e Avançar.',
    caption: 'O celular de quem apresenta: notas, cronômetro e o próximo slide.',
  },
  quiz: {
    file: 'quiz.webp',
    width: 1280,
    height: 720,
    alt: 'Uma pergunta do quiz no telão, com quatro opções e o tempo que falta.',
    caption: 'Uma pergunta do quiz no telão, com o tempo correndo.',
  },
  layouts: {
    file: 'modelos.webp',
    width: 1200,
    height: 666,
    alt: 'O mesmo slide em três modelos para o celular: Cartaz, Revista e Blocos, todos em letra grande.',
    caption: 'O mesmo slide em três dos cinco modelos para o celular.',
  },
} as const satisfies Record<string, Picture>;
