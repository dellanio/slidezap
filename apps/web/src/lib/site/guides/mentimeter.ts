/**
 * What is said about Mentimeter comes from its own pages, read on the day of `updated`. Read them
 * again before changing that date.
 */
import { LIMITS } from '@slidezap/protocol/limits';
import type { Guide } from './guide.ts';

const PLANS = 'https://www.mentimeter.com/pt-BR/plans';
const POLLS = 'https://www.mentimeter.com/pt-BR/features/live-polling';
const AUDIENCE =
  'https://help.mentimeter.com/en/articles/465589-how-many-people-can-participate-in-a-menti';

const megabytes = LIMITS.deckBytes / 2 ** 20;

export const mentimeter: Guide = {
  name: 'mentimeter',
  kind: 'guide',
  title: 'Alternativa ao Mentimeter grátis em português',
  description:
    'SlideZap ou Mentimeter? Compare o plano grátis, o uso do seu PDF, o controle pelo celular e os tipos de pergunta, com fontes oficiais e a data da consulta.',
  heading: 'Alternativa ao Mentimeter para quem já tem os slides',
  lead: 'O Mentimeter tem mais tipos de pergunta. O SlideZap leva o seu PDF ao celular da plateia, com enquete e quiz, e não cobra por isso. Veja qual serve para a sua apresentação.',
  published: '2026-12-23',
  updated: '2026-12-23',
  sections: [
    {
      title: 'Qual escolher',
      blocks: [
        'Fique com o Mentimeter se você:',
        {
          list: [
            'quer nuvem de palavras, resposta escrita ou perguntas enviadas pela plateia;',
            'monta a apresentação inteira dentro da ferramenta, com modelos prontos;',
            'trabalha em equipe na mesma apresentação ou precisa do resultado em Excel, nos planos pagos.',
          ],
        },
        'Use o SlideZap se você:',
        {
          list: [
            'já tem os slides e quer que cada pessoa acompanhe no próprio celular;',
            'quer passar os slides pelo celular, com notas e cronômetro, sem pagar;',
            'precisa de uma enquete rápida ou de um quiz, e não de uma pesquisa completa;',
            `recebe turmas de até ${LIMITS.audiencePerRoom} pessoas várias vezes no mês.`,
          ],
        },
      ],
    },
    {
      title: 'Comparação',
      blocks: [
        {
          table: {
            columns: ['SlideZap', 'Mentimeter'],
            rows: [
              [
                'Preço',
                'Grátis, sem plano pago',
                'Plano grátis e planos pagos. O Basic e o Pro são de assinatura anual',
              ],
              [
                'Participantes sem pagar',
                `Até ${LIMITS.audiencePerRoom} celulares por sala, sem cota mensal`,
                '50 por mês. A página de planos cita também participantes ilimitados uma vez por mês',
              ],
              [
                'Usar slides prontos',
                'PDF, grátis',
                'PowerPoint, Keynote ou PDF, a partir do plano Basic',
              ],
              [
                'Passar os slides pelo celular',
                'Sim, grátis, com notas e cronômetro',
                'A partir do plano Pro',
              ],
              [
                'Tipos de pergunta',
                'Enquete de Concordo e Discordo, e quiz de 2 a 4 opções',
                'Múltipla escolha, aberta, nuvem de palavras, quiz e outras',
              ],
              ['Perguntas da plateia', 'Não tem', 'Tem, também no plano grátis'],
              ['Levar os resultados', 'Arquivo JSON, grátis', 'Excel ou PDF, a partir do Basic'],
              ['Conta para quem assiste', 'Não precisa', 'Não precisa'],
            ],
          },
        },
        `O SlideZap também tem limites: cada conta guarda até ${LIMITS.decksPerAccount} apresentações, de até ${megabytes} MB e ${LIMITS.slidesPerDeck} slides, e abre uma sala por vez.`,
      ],
    },
    {
      title: 'Como levar uma apresentação para o SlideZap',
      blocks: [
        {
          steps: [
            'Exporte os seus slides para PDF no programa em que foram feitos.',
            'Suba o arquivo e escolha como ele aparece no celular da plateia. O passo a passo está em [como apresentar um PDF](/apresentar-pdf).',
            'Refaça as perguntas de quiz na própria apresentação. As de opinião viram uma afirmação para a [enquete ao vivo](/enquete-ao-vivo).',
            'Faça um ensaio com dois celulares antes do dia.',
          ],
        },
      ],
    },
    {
      title: 'Fontes desta comparação',
      blocks: [
        'As informações sobre o Mentimeter vêm das páginas oficiais dele, consultadas em 23 de dezembro de 2026. Planos mudam: confira antes de decidir.',
        {
          list: [
            `[Página de planos do Mentimeter](${PLANS}): preços, participantes, importação, controle pelo celular e exportação.`,
            `[Página de votação ao vivo do Mentimeter](${POLLS}): participação sem conta e sem aplicativo.`,
            `[Central de ajuda do Mentimeter](${AUDIENCE}): 50 participantes por mês no plano grátis.`,
          ],
        },
        'O SlideZap não tem ligação com o Mentimeter. O nome aparece aqui só para a comparação e pertence ao dono da marca.',
      ],
    },
  ],
  questions: [
    {
      question: 'O Mentimeter é gratuito?',
      answer:
        'Tem um plano gratuito. Segundo a página de planos, consultada em 23 de dezembro de 2026, ele inclui 50 participantes por mês e vários tipos de pergunta. Importar slides prontos começa no plano Basic, que é pago.',
    },
    {
      question: 'O SlideZap tem nuvem de palavras?',
      answer:
        'Não. Ele tem enquete com Concordo e Discordo, quiz com pódio, reações e links. Se a nuvem de palavras é essencial, o Mentimeter atende melhor.',
    },
    {
      question: 'Dá para importar uma apresentação do Mentimeter?',
      answer:
        'Não há importação direta. O SlideZap recebe PDF, e no Mentimeter exportar em PDF faz parte dos planos pagos, segundo a página de planos.',
    },
    {
      question: 'O SlideZap funciona em português?',
      answer:
        'Sim. O painel, o controle, o telão e a página da plateia existem em português e em inglês.',
    },
  ],
  closing: 'Teste com os slides que você já tem',
};
