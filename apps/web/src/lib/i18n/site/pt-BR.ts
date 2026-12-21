const ptBR = {
  headTitle: 'SlideZap: sua plateia acompanha o slide',
  description:
    'Suba o PDF, abra a sala e comande pelo celular. A plateia acompanha o slide, reage, vota e leva os links, sem criar conta. Grátis e de código aberto.',
  ogLocale: 'pt_BR',
  howItWorks: 'Como funciona',
  signIn: 'Entrar',
  headline: 'Sua plateia acompanha o slide e leva os links.',
  lead: 'Suba o PDF, abra a sala e comande tudo pelo celular. Quem assiste entra pelo QR, sem criar conta.',
  create: 'Criar apresentação',
  inviteOnly: 'Por enquanto, o cadastro de quem apresenta é por convite.',
  codeLabel: 'Tenho um código',
  codeSubmit: 'Entrar na sala',
  codeAmbiguous: 'O código não usa 0, O, 1, I nem L. Confira no telão.',
  codeInvalid: 'O código tem só letras e números. Confira no telão.',
  codeLength: 'O código tem 4 caracteres. Confira no telão.',
  /** The sample slide of the opening picture. */
  example: {
    title: 'Sombra é infraestrutura',
    lines: ['Sombra é', 'infra-', 'estrutura'],
    caption: ['Árvore na calçada vale tanto', 'quanto poste e bueiro.'],
  },
  steps: {
    upload: { title: 'Suba o PDF', text: 'Os slides e os links saem do arquivo.' },
    open: { title: 'Abra a sala', text: 'Um QR leva a plateia para o slide.' },
    control: { title: 'Comande pelo celular', text: 'Avance, aponte e abra votações.' },
  },
  free: 'Grátis e sem anúncio.',
  openSource: 'Código aberto no GitHub',
  speakers: {
    title: 'Para quem apresenta',
    pdf: 'O PDF não sai do seu computador: só vão as imagens dos slides e os links.',
    notes: 'Suas notas aparecem só no seu celular.',
    offline: 'Se a internet cair, o telão segue pelo teclado ou pelo passador.',
    summary: 'No fim, você vê um resumo e a plateia fica com os links por 7 dias.',
    limits: (decks: number, megabytes: number, slides: number, phones: number) =>
      `Cada conta guarda até ${decks} apresentações, de até ${megabytes} MB e ${slides} slides. Cabem até ${phones} celulares por sala.`,
  },
  report: {
    title: 'Denunciar uma sala',
    description: 'Avise quem mantém o SlideZap sobre uma sala com golpe, ofensa ou uso indevido.',
    lead: 'Viu um golpe, uma ofensa ou um material usado sem autorização? Conte aqui. Não pedimos o seu nome nem o seu e-mail.',
    code: 'Código da sala',
    reason: 'Motivo',
    reasons: {
      phishing: 'Golpe ou link enganoso',
      offensive: 'Conteúdo ofensivo',
      copyright: 'Material usado sem autorização',
      other: 'Outro motivo',
    },
    details: 'O que aconteceu (opcional)',
    detailsHint: 'Não escreva dados pessoais, seus ou de outras pessoas.',
    count: (used: number, max: number) => `${used} de ${max} caracteres`,
    send: 'Enviar denúncia',
    sending: 'Enviando…',
    missingReason: 'Escolha um motivo.',
    sentTitle: 'Denúncia enviada',
    sentBody: 'Obrigado por avisar. Quem mantém o site vai analisar.',
    home: 'Ir para a página inicial',
    notFound: 'Não achamos essa sala. Confira o código.',
    gone: 'Essa sala já saiu do ar. Não há mais o que denunciar por aqui.',
    tooMany: 'Muitas tentativas em pouco tempo. Espere um minuto e tente de novo.',
    offline: 'Sem conexão. Confira a internet e tente de novo.',
    failed: 'Não deu para enviar agora. Tente de novo em instantes.',
  },
};

export type Messages = typeof ptBR;
export default ptBR;
