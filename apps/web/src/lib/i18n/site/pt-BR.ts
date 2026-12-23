const ptBR = {
  headTitle: 'Sua apresentação ao vivo no celular da plateia | SlideZap',
  description:
    'Suba o PDF e a plateia acompanha os slides no celular, reage e responde à enquete ao vivo. Entra por QR ou pelo WhatsApp, sem app e sem conta. Grátis.',
  ogLocale: 'pt_BR',
  howItWorks: 'Como funciona',
  signIn: 'Entrar',
  headline: {
    lead: 'Sua apresentação ao vivo',
    punch: 'no celular da plateia',
    /** The end of the headline, in another colour. */
    mark: 'da plateia',
  },
  lead: 'O celular já está na mão de todo mundo: ponha os seus slides dentro dele. A plateia entra pelo QR ou pelo link no WhatsApp, reage, vota e recebe os links que você cita. E você passa os slides pelo celular, com o roteiro e o cronômetro na mão.',
  create: 'Criar apresentação',
  inviteOnly: 'Por enquanto, o cadastro de quem apresenta é por convite.',
  codeLabel: 'Tenho um código',
  codeSubmit: 'Entrar na sala',
  codeAmbiguous: 'O código não usa 0, O, 1, I nem L. Confira no telão.',
  codeInvalid: 'O código tem só letras e números. Confira no telão.',
  codeLength: 'O código tem 4 caracteres. Confira no telão.',
  /** The talk that the pictures pretend to be showing. */
  example: {
    deck: 'Cidades que esfriam',
    title: 'Sombra é infraestrutura',
    lines: ['Sombra é', 'infra-', 'estrutura'],
    caption: ['Árvore na calçada vale tanto', 'quanto poste e bueiro.'],
    next: {
      title: 'Onde falta sombra',
      lines: ['Onde falta', 'sombra'],
      caption: ['Graus a mais na calçada', 'ao meio-dia.'],
      places: ['Praça', 'Porto', 'Centro', 'Estação'],
    },
    link: 'Manual de arborização',
    otherLink: 'Mapa de calor da cidade',
    notes: 'Contar o caso da Rua das Flores. Perguntar quem já trocou de calçada por causa do sol.',
    quiz: ['Asfalto novo', 'Muro pintado', 'Árvore grande', 'Placa de metal'],
  },
  demo: {
    title: 'O que acontece durante a palestra',
    slide: 'O slide muda',
    link: 'O link chega',
    poll: 'A sala vota',
    pause: 'Pausar',
    play: 'Continuar',
    /** Whose each device of the picture is. */
    speaker: 'Apresentador',
    audience: 'Plateia',
    picture: (scene: string) =>
      `O notebook do apresentador, com o telão, e o celular da plateia, lado a lado. ${scene}.`,
  },
  /** Also what the picture of the link previews says. */
  pitch: 'Seu público acompanha tudo pelo celular.',
  pitchMark: 'pelo celular.',
  moments: {
    title: 'Toda palestra tem esses momentos',
    poll: {
      before: '“Alguma pergunta?” E a sala fica em silêncio.',
      title: 'A sala responde em segundos',
      text: 'Pergunte em voz alta, em qualquer slide. A plateia toca em Concordo ou Discordo, e o placar aparece no telão.',
    },
    link: {
      before: 'Todo mundo levanta o celular para fotografar um link.',
      title: 'O link chega sozinho',
      text: 'Ele aparece no celular da plateia quando você chega no slide. Depois da palestra, continua lá por 7 dias.',
    },
    reactions: {
      before: 'Você olha para a sala e não sabe se ela está com você.',
      title: 'As reações sobem no telão',
      text: 'Palmas, corações e ideias aparecem na hora. No fim, o relatório mostra os slides que mais mexeram com a sala e os links mais abertos.',
    },
    quiz: {
      before: 'A enquete fica em outra aba, com outro login.',
      title: 'Tudo na mesma apresentação',
      text: 'Votação e quiz abrem no mesmo controle dos slides. A plateia não instala nada nem cria conta, e você não paga por isso.',
    },
  },
  zap: {
    title: 'Manda no zap',
    text: 'Copie o link da sala e mande no grupo. Quem está na última fileira, no corredor ou em casa abre no navegador e vê o mesmo slide que você, na mesma hora.',
    group: 'Turma de Urbanismo',
    members: '38 participantes',
    today: 'Hoje',
    field: 'Mensagem',
    question: { from: 'Caio', text: 'Que horas começa?' },
    speaker: 'Marina',
    message: 'Começa em 5 minutos. Acompanhe por aqui:',
    replies: {
      first: { from: 'Caio', text: 'Já entrei!' },
      second: { from: 'Bia', text: 'Daqui do corredor também está passando.' },
    },
    scenes: {
      title: 'O caminho do link',
      send: 'Você manda o link',
      tap: 'A pessoa toca',
      watch: 'E assiste ao vivo',
    },
    picture: (scene: string) => `Um celular com o grupo da turma no WhatsApp. ${scene}.`,
  },
  steps: {
    upload: { title: 'Suba o PDF', text: 'Os slides e os links saem do arquivo.' },
    open: {
      title: 'Chame a plateia',
      text: 'Mostre o QR no telão ou mande o link no WhatsApp.',
    },
    control: {
      title: 'Comande pelo celular',
      text: 'Passe os slides com o roteiro e o cronômetro na mão.',
    },
  },
  free: 'Grátis e sem anúncio.',
  speakers: {
    title: 'Seu celular é o controle',
    control:
      'Avance, volte, abra a votação, aponte com o laser ou apague o telão, de qualquer lugar da sala.',
    pdf: 'O PDF não sai do seu computador: só vão as imagens dos slides, o texto deles e os links.',
    notes: 'O roteiro e o cronômetro aparecem só para você.',
    offline: 'Se a internet cair, o telão segue pelo teclado ou pelo passador.',
    summary: 'No fim, você vê um resumo e a plateia fica com os links por 7 dias.',
    limits: (decks: number, megabytes: number, slides: number, phones: number) =>
      `Cada conta guarda até ${decks} apresentações, de até ${megabytes} MB e ${slides} slides. Cabem até ${phones} celulares por sala.`,
  },
  closing: {
    title: 'Sua próxima palestra cabe no celular da plateia',
  },
  questions: {
    title: 'Perguntas frequentes',
    what: {
      question: 'O que é o SlideZap?',
      answer:
        'É uma ferramenta grátis para palestras e aulas. Quem apresenta sobe um PDF e passa os slides pelo celular. A plateia acompanha no próprio celular, reage, vota e abre os links.',
    },
    account: {
      question: 'Quem assiste precisa de conta ou de aplicativo?',
      answer:
        'Não. Basta apontar a câmera para o QR do telão, ou digitar o código de 4 caracteres, e a página abre no navegador. Só quem apresenta tem conta.',
    },
    whatsapp: {
      question: 'Dá para mandar a apresentação pelo WhatsApp?',
      answer:
        'Sim. Com a sala aberta, copie o link ou toque em Mandar no WhatsApp. Quem recebe abre no navegador e acompanha os slides ao vivo, de qualquer lugar. O som não passa por aqui: para quem está longe, use também uma chamada.',
    },
    remote: {
      question: 'Como passo os slides pelo celular?',
      answer:
        'Abra a sala no painel e leia o QR do controle com o seu celular. Ele avança os slides, mostra as suas notas e o tempo, aponta no telão e abre votações.',
    },
    formats: {
      question: 'Funciona com PowerPoint, Google Slides e Keynote?',
      answer:
        'Sim: exporte a apresentação para PDF e suba o arquivo. Animações e vídeos não passam para o PDF.',
    },
    offline: {
      question: 'E se a internet cair no meio da palestra?',
      answer:
        'O telão já guardou todos os slides e segue pelo teclado ou pelo passador. Quando a rede volta, os celulares se atualizam sozinhos.',
    },
    price: {
      question: 'Quanto custa e quais são os limites?',
      answer: (decks: number, megabytes: number, slides: number, phones: number) =>
        `É grátis e sem anúncio. Cada conta guarda até ${decks} apresentações, de até ${megabytes} MB e ${slides} slides, e cada sala recebe até ${phones} celulares.`,
    },
    quiz: {
      question: 'Dá para fazer votação e quiz ao vivo?',
      answer:
        'Sim. Cada slide pode ter uma votação rápida, com o resultado no telão. O quiz é opcional e tem tempo por pergunta, pontos e pódio.',
    },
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
  visits: {
    title: 'Podemos contar a sua visita?',
    text: 'Usamos o Google Analytics para saber quais páginas ajudam. Só nas páginas públicas, sem anúncios, e só se você aceitar.',
    more: 'Saiba mais',
    yes: 'Aceitar',
    no: 'Recusar',
    change: 'Contagem de visitas',
  },
};

export type Messages = typeof ptBR;
export default ptBR;
