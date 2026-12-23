import type { Guide } from './guide.ts';
import { pictures } from './pictures.ts';

const GOOGLE =
  'https://support.google.com/docs/answer/2763168?hl=pt-BR&co=GENIE.Platform%3DAndroid';
const MICROSOFT =
  'https://support.microsoft.com/pt-br/word/save-a-pdf-of-your-file-on-your-mobile-device';
const CANVA = 'https://www.canva.com/help/download-or-purchase/';

export const phoneSlides: Guide = {
  name: 'phoneSlides',
  kind: 'post',
  title: 'Como fazer slides pelo celular e apresentar',
  description:
    'Tem como fazer slide pelo celular? Tem. Veja qual aplicativo usar, como salvar em PDF e como apresentar os slides pelo mesmo celular, sem notebook.',
  heading: 'Como fazer slides pelo celular e apresentar sem notebook',
  lead: 'Tem como fazer slide pelo celular? Tem, e dá para apresentar pelo mesmo aparelho. O caminho é montar num aplicativo, salvar em PDF e abrir uma sala para a plateia acompanhar.',
  published: '2026-12-23',
  updated: '2026-12-23',
  sections: [
    {
      title: 'Qual aplicativo usar',
      blocks: [
        'Os três abaixo têm versão para Android e iPhone e salvam a apresentação em PDF.',
        {
          list: [
            `Google Slides: simples e com cópia automática na sua conta Google. Exporta para PDF e PPTX, segundo a [ajuda do Google](${GOOGLE}).`,
            `PowerPoint: a melhor escolha se o arquivo já nasceu nele. O PDF sai pela opção Imprimir, como explica o [suporte da Microsoft](${MICROSOFT}).`,
            `Canva: parte de modelos prontos, bom para quem não quer desenhar. O arquivo sai em Compartilhar e depois Baixar, segundo a [ajuda do Canva](${CANVA}).`,
          ],
        },
        'No iPhone também há o Keynote, da Apple. Se você está na dúvida, comece pelo Google Slides.',
      ],
    },
    {
      title: 'Passo a passo no Google Slides',
      blocks: [
        {
          steps: [
            'Instale o aplicativo Google Slides e entre com a sua conta Google.',
            'Toque no sinal de mais e crie uma apresentação nova, em branco ou a partir de um modelo.',
            'Escreva primeiro só os títulos, um por slide. Eles são o roteiro da sua fala.',
            'Volte em cada slide e acrescente uma imagem, um número ou até três linhas de texto.',
            'Abra o menu do arquivo, procure a opção de compartilhar e exportar e salve como PDF.',
          ],
        },
        'Os nomes dos menus mudam um pouco de uma versão para outra. Se não achar o PDF, procure por exportar, salvar como ou imprimir.',
      ],
    },
    {
      title: 'Como deixar o slide legível em tela pequena',
      blocks: [
        {
          list: [
            'Faça o teste do braço esticado: se você não lê o slide no seu celular, a plateia também não vai ler.',
            'Uma ideia por slide. Dividir em dois é melhor do que diminuir a letra.',
            'Texto escuro em fundo claro, ou o contrário. Cinza sobre foto some no projetor.',
            'Fale o que é detalhe. No slide fica só o que a pessoa precisa ver.',
            'Teste os links depois de salvar em PDF.',
          ],
        },
      ],
    },
    {
      title: 'Como apresentar os slides pelo celular',
      blocks: [
        'Dá para ligar o celular na TV por cabo ou por espelhamento, mas aí a sala vê também as suas notificações. Com o SlideZap o celular vira o controle, e os slides aparecem no telão e no celular de cada pessoa.',
        {
          steps: [
            'Abra o SlideZap no navegador do celular, crie a sua conta e suba o PDF.',
            'Escolha como a plateia vai ver os slides. Há cinco modelos de letra grande, além do original.',
            'Abra a sala e mande o link no grupo do WhatsApp.',
            'Toque em Usar este celular de controle e comece. Você vê as notas, o cronômetro e o próximo slide.',
          ],
        },
        pictures.remote,
        'Se houver um computador com projetor, abra nele o endereço do telão, que o painel mostra, e digite o código e o PIN da sala. O telão passa a seguir o seu celular. Os detalhes estão em [como apresentar um PDF](/apresentar-pdf).',
      ],
    },
    {
      title: 'Faça a plateia participar',
      blocks: [
        'Com a sala aberta, qualquer slide pode virar uma pergunta. Veja como abrir uma [enquete ao vivo](/enquete-ao-vivo) e outras ideias para [slides interativos](/slides-interativos).',
      ],
    },
  ],
  questions: [
    {
      question: 'Tem como fazer slide pelo celular de graça?',
      answer:
        'Tem. O Google Slides é gratuito para quem tem conta Google, e o Canva tem um plano grátis. O SlideZap, para apresentar, também não cobra.',
    },
    {
      question: 'Dá para apresentar slides pelo celular sem projetor?',
      answer:
        'Dá. No SlideZap o telão é opcional: a plateia abre o link e acompanha cada slide no próprio celular.',
    },
    {
      question: 'O SlideZap cria os slides?',
      answer:
        'Não. Ele apresenta o PDF que você já fez em outro aplicativo e cuida da parte ao vivo: slides no celular, votação, reações e links.',
    },
  ],
  closing: 'Slides prontos no celular? Abra a sala',
};
