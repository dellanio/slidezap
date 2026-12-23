import { LIMITS } from '@slidezap/protocol/limits';
import type { Guide } from './guide.ts';
import { pictures } from './pictures.ts';

const megabytes = LIMITS.deckBytes / 2 ** 20;

export const presentPdf: Guide = {
  name: 'presentPdf',
  kind: 'guide',
  title: 'Apresentar PDF no telão e no celular da plateia',
  description:
    'Veja como apresentar um PDF em tela cheia e como levar os slides ao celular da plateia, por QR ou WhatsApp. Grátis, sem app e sem conta para quem assiste.',
  heading: 'Como apresentar um PDF, do telão ao celular',
  lead: 'O PDF guarda as letras e o desenho de cada página, então abre igual no computador do evento. Falta a última fileira conseguir ler. Veja como projetar o arquivo e como pôr os slides no celular de cada pessoa.',
  published: '2026-12-23',
  updated: '2026-12-23',
  sections: [
    {
      title: 'Em tela cheia, no projetor',
      blocks: [
        'Se você só precisa projetar, o leitor de PDF resolve.',
        {
          steps: [
            'Abra o PDF no Acrobat Reader ou no navegador do computador ligado ao projetor.',
            'Entre em tela cheia. No Acrobat Reader o atalho é Ctrl + L, ou Command + L no Mac. No navegador do Windows, a tecla F11 esconde as barras da janela.',
            'Passe as páginas com as setas do teclado ou com um passador. Para sair, repita o atalho.',
          ],
        },
        'O limite desse jeito é a distância. Quem senta no fundo não lê a letra pequena, ninguém consegue tocar num link do slide e você fica preso ao computador.',
      ],
    },
    {
      title: 'No celular da plateia, com o SlideZap',
      blocks: [
        'O SlideZap transforma o PDF em uma sala ao vivo. O telão mostra o arquivo como ele é, e cada pessoa acompanha no próprio celular, no mesmo slide que você.',
        {
          steps: [
            'Crie a sua conta e suba o PDF. O arquivo é lido no seu navegador e não sai do seu computador: só vão as imagens dos slides, o texto deles e os links.',
            'Escolha como os slides aparecem no celular: iguais ao PDF ou em um dos cinco modelos de letra grande.',
            'Abra a sala. Mostre o QR no telão ou mande o link no grupo do WhatsApp.',
            'No computador do projetor, abra o endereço do telão, que o painel mostra, e digite o código e o PIN da sala.',
            'Passe os slides pelo seu celular, com as suas notas e o cronômetro na tela.',
          ],
        },
        pictures.layouts,
      ],
    },
    {
      title: 'O que cada pessoa pode fazer',
      blocks: [
        {
          list: [
            'Ampliar o slide com dois dedos e voltar aos que já passaram. O que você ainda não mostrou não aparece.',
            'Abrir, copiar e guardar os links de cada slide. Depois da palestra eles ficam no ar por 7 dias.',
            'Mandar reações, que sobem no telão.',
            'Responder a uma [enquete ao vivo](/enquete-ao-vivo) ou a um quiz.',
          ],
        },
        pictures.audience,
      ],
    },
    {
      title: 'Como preparar o PDF para a apresentação',
      blocks: [
        {
          list: [
            'No PowerPoint, use Arquivo, Exportar, Criar PDF/XPS. No Google Slides, use Arquivo, Fazer download, Documento PDF. No Canva, use Compartilhar e depois Baixar.',
            'Animação e vídeo não passam para o PDF. Se um slide mostra os itens um a um, faça uma cópia do slide para cada item antes de exportar.',
            'Deixe uma ideia por slide. Texto curto fica legível no telão e no celular.',
            'Escreva os links como links de verdade, e não como imagem. Assim eles continuam clicáveis.',
            `Confira o tamanho: no SlideZap cabem arquivos de até ${megabytes} MB e ${LIMITS.slidesPerDeck} slides.`,
          ],
        },
        'Os slides ainda não existem e você só tem o celular à mão? Veja [como fazer slides pelo celular](/blog/como-fazer-slides-para-apresentar-pelo-celular).',
      ],
    },
  ],
  questions: [
    {
      question: 'Preciso mandar o PDF para a plateia?',
      answer:
        'Não. Cada pessoa vê os slides no navegador, ao vivo, e não recebe o arquivo. Se quiser distribuir o PDF, ponha um link para ele em um dos slides.',
    },
    {
      question: 'Dá para apresentar um PDF pelo celular, sem computador?',
      answer:
        'Dá. Abra a sala no navegador do celular, mande o link para a plateia e escolha usar este celular de controle. O telão é opcional.',
    },
    {
      question: 'E se a internet cair no meio da apresentação?',
      answer:
        'O telão já guardou todos os slides e segue pelo teclado ou pelo passador. Quando a rede volta, os celulares se atualizam sozinhos.',
    },
    {
      question: 'Quanto custa?',
      answer: `Nada. Cada conta guarda até ${LIMITS.decksPerAccount} apresentações, e cada sala recebe até ${LIMITS.audiencePerRoom} celulares.`,
    },
  ],
  closing: 'Seu PDF já está pronto. Falta a sala.',
};
