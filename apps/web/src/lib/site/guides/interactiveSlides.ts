import { LIMITS } from '@slidezap/protocol/limits';
import type { Guide } from './guide.ts';
import { pictures } from './pictures.ts';

export const interactiveSlides: Guide = {
  name: 'interactiveSlides',
  kind: 'guide',
  title: 'Slides interativos: o que são e como fazer',
  description:
    'Slides interativos deixam a plateia votar, reagir e abrir links durante a apresentação. Veja cinco ideias e como montar os seus a partir de um PDF.',
  heading: 'Slides interativos: o que são e como fazer',
  lead: 'Slide interativo é o que pede uma resposta de quem assiste: um voto, uma reação, um toque num link. Você não precisa refazer a apresentação para isso. Precisa escolher os momentos certos.',
  published: '2026-12-23',
  updated: '2026-12-23',
  sections: [
    {
      title: 'Dois tipos de slide interativo',
      blocks: [
        'O nome serve para duas coisas diferentes, e vale saber qual você procura.',
        {
          list: [
            'Slide com botões: quem apresenta clica num menu e pula para outra parte. É um recurso do próprio PowerPoint, do Google Slides ou do Canva, e a plateia só olha.',
            'Slide que recebe respostas: a plateia participa pelo celular e o resultado aparece para todos. É deste que esta página trata.',
          ],
        },
      ],
    },
    {
      title: 'Cinco ideias para usar na próxima apresentação',
      blocks: [
        {
          steps: [
            'Comece com um voto. Uma frase para a sala concordar ou discordar, já no segundo slide, mostra a todos que o celular está liberado.',
            'Vote antes e depois. Abra a mesma pergunta antes do seu argumento e de novo no fim. A diferença entre os dois placares vira assunto.',
            'Confira o que ficou. Ao fechar um bloco de aula, faça uma pergunta de quiz e veja se dá para seguir ou se é hora de voltar.',
            'Entregue o link na hora. Quando o slide cita um livro, uma planilha ou um formulário, o link chega ao celular de cada pessoa, sem foto do telão.',
            'Deixe a sala reagir. Palmas e dúvidas aparecem sem ninguém precisar interromper.',
          ],
        },
      ],
    },
    {
      title: 'Como montar os seus slides interativos',
      blocks: [
        {
          steps: [
            'Faça os slides no programa que você já usa e exporte para PDF.',
            'Marque os momentos de participação. Dois ou três em meia hora bastam: em excesso, a votação vira interrupção.',
            'Escreva cada pergunta como uma afirmação curta, daquelas que dividem a sala.',
            'Suba o PDF no SlideZap. Se quiser quiz, registre as perguntas, as opções e o tempo de cada uma.',
            'Abra a sala, mostre o QR nos primeiros slides e passe a apresentação pelo celular.',
            'Ensaie uma vez com o celular de alguém. Depois do ensaio dá para zerar os números.',
          ],
        },
        'O passo a passo do arquivo está em [como apresentar um PDF](/apresentar-pdf).',
      ],
    },
    {
      title: 'Como o SlideZap deixa o slide interativo',
      blocks: [
        'Qualquer slide do seu PDF pode abrir uma [enquete ao vivo](/enquete-ao-vivo), com Concordo e Discordo e o placar no telão. O quiz tem de duas a quatro opções, tempo por pergunta, pontos e pódio. Os links saem do próprio arquivo, e as reações sobem ao lado do slide.',
        pictures.bigScreen,
        'No fim, um relatório mostra os slides com mais reações, os links mais abertos e o resultado de cada votação.',
        'O que ele não faz: criar slides, nuvem de palavras e pergunta com resposta escrita. Se você depende disso, a comparação com o [Mentimeter](/alternativa-mentimeter) ajuda a escolher.',
      ],
    },
    {
      title: 'O que evitar',
      blocks: [
        {
          list: [
            'Pedir para instalar um aplicativo. Cada passo antes da primeira pergunta deixa gente de fora.',
            'Perguntar e não usar a resposta. Diga em voz alta o que o placar muda no que vem a seguir.',
            'Abrir a votação antes de a sala entrar. Dê um minuto para o QR no começo.',
            'Pôr texto demais no slide da pergunta. A pergunta é sua: fale em voz alta.',
          ],
        },
      ],
    },
  ],
  questions: [
    {
      question: 'Preciso do PowerPoint para fazer slides interativos?',
      answer:
        'Não. O SlideZap recebe PDF, então serve qualquer programa que exporte para esse formato, como Google Slides, Canva, Keynote e PowerPoint.',
    },
    {
      question: 'A plateia precisa instalar alguma coisa ou criar conta?',
      answer:
        'Não. Cada pessoa lê o QR, abre o link ou digita o código da sala, e a página abre no navegador do celular.',
    },
    {
      question: 'Funciona em aula ou reunião a distância?',
      answer:
        'Funciona. Mande o link da sala no grupo ou no chat da chamada. O som não passa pelo SlideZap, então mantenha a chamada aberta para a voz.',
    },
    {
      question: 'Quantas pessoas podem participar?',
      answer: `Até ${LIMITS.audiencePerRoom} celulares por sala, sem cota mensal e sem custo.`,
    },
  ],
  closing: 'Escolha um slide e faça a primeira pergunta',
};
