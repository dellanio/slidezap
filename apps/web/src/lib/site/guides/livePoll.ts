import { LIMITS } from '@slidezap/protocol/limits';
import { QUIZ_LIMITS } from '@slidezap/protocol/quiz';
import type { Guide } from './guide.ts';
import { pictures } from './pictures.ts';

const { rounds, minOptions, maxOptions, minSeconds, maxSeconds } = QUIZ_LIMITS;

export const livePoll: Guide = {
  name: 'livePoll',
  kind: 'guide',
  title: 'Enquete online ao vivo para apresentações',
  description:
    'Abra uma enquete ao vivo em qualquer slide e veja o placar no telão. A plateia vota pelo celular, sem app e sem conta. Também tem quiz com pódio. Grátis.',
  heading: 'Enquete ao vivo, sem app e sem conta',
  lead: 'Pergunte em voz alta e toque em Votação. A plateia responde pelo celular, e o placar aparece no telão enquanto os votos chegam.',
  published: '2026-12-23',
  updated: '2026-12-23',
  sections: [
    {
      title: 'Como fazer uma enquete durante a apresentação',
      blocks: [
        {
          steps: [
            'Suba o PDF dos seus slides e abra a sala.',
            'Mostre o QR no telão ou mande o link no WhatsApp. Quem já está na sala não precisa entrar em outro lugar para votar.',
            'Em qualquer slide, faça a pergunta em voz alta e toque em Votação no seu celular.',
            'Cada pessoa toca em Concordo ou Discordo. Dá para mudar o voto até você fechar.',
            'Comente o placar e siga para o próximo slide.',
          ],
        },
        pictures.audience,
      ],
    },
    {
      title: 'Enquete ou quiz?',
      blocks: [
        'Os dois abrem no mesmo controle dos slides. A diferença é o que você quer saber.',
        {
          table: {
            columns: ['Enquete', 'Quiz'],
            rows: [
              ['Serve para', 'Ouvir a opinião da sala', 'Conferir quem entendeu'],
              [
                'Respostas',
                'Concordo ou Discordo',
                `De ${minOptions} a ${maxOptions} opções, uma delas certa`,
              ],
              [
                'Preparo',
                'Nenhum: abre na hora',
                `Perguntas registradas antes, até ${rounds} por apresentação`,
              ],
              [
                'Tempo',
                'Você fecha quando quiser',
                `De ${minSeconds} a ${maxSeconds} segundos por pergunta`,
              ],
              ['Quem responde', 'Não diz o nome', 'Escolhe um apelido'],
              ['No fim', 'Placar no telão', 'Pontos e pódio'],
            ],
          },
        },
        pictures.quiz,
      ],
    },
    {
      title: 'Perguntas que funcionam com Concordo e Discordo',
      blocks: [
        'Troque a pergunta aberta por uma afirmação. Em vez de “O que vocês acham de trabalho remoto?”, diga “Trabalho melhor de casa do que no escritório”.',
        {
          list: [
            'Em aula: “Eu saberia explicar isto para um colega.”',
            'Em palestra: “Já passei por esta situação no último mês.”',
            'Em treinamento: “Consigo usar isto na segunda-feira.”',
            'Em reunião: “Podemos decidir hoje com o que já sabemos.”',
          ],
        },
        'Se o placar ficar dividido, peça a opinião de alguém de cada lado. É aí que a conversa começa.',
      ],
    },
    {
      title: 'Depois da votação',
      blocks: [
        'O resultado de cada enquete fica no relatório da apresentação, ao lado do slide em que ela foi aberta, com as reações e os links mais abertos.',
      ],
    },
    {
      title: 'Quando usar outra ferramenta',
      blocks: [
        'A enquete do SlideZap tem duas respostas e acontece durante a apresentação. Para uma pesquisa que fica aberta por dias, use um formulário. Para nuvem de palavras, várias opções de opinião ou respostas escritas, veja a comparação com o [Mentimeter](/alternativa-mentimeter).',
        'Para mais ideias de participação, leia sobre [slides interativos](/slides-interativos).',
      ],
    },
  ],
  questions: [
    {
      question: 'A enquete é anônima?',
      answer:
        'A votação não pede nome, e quem apresenta vê só a contagem. No quiz, cada pessoa escolhe um apelido para aparecer no pódio.',
    },
    {
      question: 'Uma pessoa pode votar mais de uma vez?',
      answer:
        'Cada celular tem um voto por enquete. Dá para trocar de lado até a votação fechar, e vale o último toque.',
    },
    {
      question: 'Preciso de telão?',
      answer:
        'Não. Sem telão, a plateia vê o slide, a votação e o placar no próprio celular. Funciona em sala de aula e em chamada de vídeo.',
    },
    {
      question: 'Quantos votos cabem em uma enquete?',
      answer: `Cada sala recebe até ${LIMITS.audiencePerRoom} celulares ao mesmo tempo, sem cobrança.`,
    },
  ],
  closing: 'Faça a primeira enquete na sua próxima apresentação',
};
