export interface Section {
  title: string;
  text?: string[];
  list?: string[];
  link?: { text: string; href: string };
}

export interface Document {
  title: string;
  description: string;
  intro: string;
  sections: Section[];
}

export interface Messages {
  contactTitle: string;
  /** Comes before the address. */
  contact: string;
  contactMissing: string;
  report: string;
  /** Says what is kept and for how long, never what the site is built with. */
  privacy: Document;
  /** What changes in the policy of a site that counts visits (`site/privacy.ts`). */
  visits: { intro: string; noOtherCookies: string; otherCookies: string; section: Section };
  terms: Document;
}

const ptBR: Messages = {
  contactTitle: 'Quem mantém este site',
  contact:
    'Quem publicou esta instalação do SlideZap responde por ela. Para falar com essa pessoa, escreva para',
  contactMissing:
    'Quem publicou esta instalação do SlideZap responde por ela. O e-mail de contato ainda não foi informado.',
  report: 'Denunciar uma sala',
  privacy: {
    title: 'Política de privacidade',
    description: 'O que o SlideZap guarda, por quanto tempo e como apagar.',
    intro:
      'O SlideZap guarda o mínimo para a palestra funcionar. Não há anúncios nem rastreadores de publicidade ou de análise.',
    sections: [
      {
        title: 'Quem assiste',
        text: [
          'A plateia não cria conta e não precisa dar nome nem e-mail. A única coisa pedida é um apelido, e só a quem decide jogar um quiz.',
          'O navegador sorteia um identificador para cada sala. Ele serve para contar aparelhos, aceitar um voto por aparelho e um clique por link. Limpar o navegador gera outro.',
          'A sala ao vivo guarda esse identificador com o primeiro e o último horário em que foi visto, o voto e os links abertos. Reações viram totais, não são guardadas por aparelho. Tudo isso é apagado com a sala; para quem apresenta ficam só números e, depois de um quiz, os apelidos do pódio.',
          'Quiz: quem apresenta pode abrir um. Quem quer jogar escolhe um apelido, guardado com a sala junto do identificador sorteado, das respostas, do tempo de cada uma e dos pontos. O apelido aparece para a sala toda no placar e no pódio: não use o seu nome completo se não quiser ser reconhecido.',
          'O SlideZap não guarda o seu endereço IP. Ele é usado só de passagem, para evitar abusos.',
          'Uma denúncia guarda a sala, o motivo e o texto escrito, e nada sobre quem enviou.',
        ],
      },
      {
        title: 'Quem apresenta',
        list: [
          'Da conta: e-mail, nome, senha (guardada de forma protegida; o SlideZap nunca a vê) e, se você entrar com o Google, o perfil básico da conta Google. Também a situação da conta, datas e contagens de uso.',
          'Das apresentações: as imagens dos slides, o texto e as cores lidos deles, a escolha de como aparecem no celular, títulos, ajustes, links, notas e as perguntas e respostas do quiz. O PDF nunca sai do seu computador.',
          'Enquanto a sala existe: uma cópia da apresentação e o seu nome de exibição, com os dados da plateia descritos acima.',
          'Das palestras: código, título, datas, resumo e relatório, com contagens e os nomes dos links e, depois de um quiz, as perguntas e os apelidos do pódio.',
          'Denúncias sobre as suas palestras.',
          'Se você entrou por convite: o registro do convite, sem o endereço de e-mail.',
        ],
        text: [
          'As notas, os slides ainda não mostrados e a resposta certa de uma pergunta do quiz ainda não revelada nunca são enviados à plateia.',
          'Se você permitir, a plateia pode baixar, no fim da palestra, um PDF com os slides que já podia ver no celular. Ele é montado no aparelho de quem baixa, com as mesmas imagens. Essa cópia fica com a pessoa e não é apagada com a sala. A escolha é feita ao enviar o PDF e pode mudar nos ajustes da apresentação.',
          'Quando alguém cola o link de uma sala aberta em um aplicativo como o WhatsApp, o aplicativo lê o título da palestra para montar o cartão do link. Essa cópia fica na conversa e não é apagada com a sala. O cartão não leva slides nem o seu nome.',
        ],
      },
      {
        title: 'Outras empresas e outros países',
        text: [
          'O SlideZap usa serviços de outras empresas para o login, para guardar os dados e para hospedar, proteger e entregar o site. Os dados descritos aqui passam por elas ou ficam guardados com elas.',
          'Na hora de criar a conta, uma delas pode conferir se quem está ali é uma pessoa, e não um robô. Para isso ela lê sinais do navegador e o endereço IP. O SlideZap recebe só a resposta e não a guarda. A plateia nunca passa por isso.',
          'Essas empresas podem registrar os acessos, com o endereço IP, segundo as políticas delas. Parte dos dados é tratada fora do Brasil, inclusive nos Estados Unidos.',
          'Para saber quais são, pergunte a quem mantém este site.',
        ],
      },
      {
        title: 'Por quanto tempo',
        list: [
          'Conta e apresentações: até você apagar.',
          'Imagens dos slides: apagadas depois de 90 dias sem uso. O texto lido dos slides, os links e as notas ficam, e dá para enviar o PDF de novo.',
          'Sala aberta e sem uso: encerra sozinha depois de 7 dias.',
          'Página de links e dados da sala: 7 dias depois de encerrar. Se o resumo ainda não pôde ser salvo, até mais 7 dias.',
          'Resumos e relatórios das palestras, com os apelidos do pódio de um quiz: 12 meses.',
          'Denúncias: até a conta denunciada ser excluída. Não vencem sozinhas.',
          'Convites: até serem retirados ou até a conta que os usou ser excluída.',
          'Contagens diárias de uso: cerca de 30 dias.',
        ],
        text: [
          'O que venceu é apagado aos poucos, todos os dias, então pode levar alguns dias a mais.',
        ],
      },
      {
        title: 'Cookies e o que fica no seu aparelho',
        list: [
          'Em qualquer página: o idioma escolhido.',
          'Plateia: o identificador sorteado para cada sala.',
          'Telão: a própria página, as imagens dos slides, os títulos, os links e a posição da palestra, para continuar sem internet. Os dados da palestra são apagados quando o telão vê a sala encerrada.',
          'Telão: o tema em uso. Controle no celular: o tamanho das notas.',
          'Telão e controle no celular: um cookie que liga o aparelho àquela sala, por até 7 dias. O SlideZap não usa outros cookies.',
          'Quem apresenta: a sua sessão de login; uma marca dos PDFs já enviados, para retomar um envio; os códigos que ligam o telão e o controle, só enquanto a aba está aberta; o horário do último e-mail de confirmação; e, durante uma exclusão de conta, a marca de que ela está em andamento.',
        ],
        text: [
          'Se você entrar com o Google, a janela do Google pode guardar os cookies dela. Limpar os dados do navegador apaga o que está no seu aparelho.',
        ],
      },
      {
        title: 'Como apagar',
        list: [
          'Uma palestra: apagar a sala remove na hora a sala ao vivo, a página de links, o resumo e o relatório, com os apelidos do pódio.',
          'Uma apresentação: remove imagens, links, notas e quiz. Palestras já feitas mantêm a própria cópia dos links até a página vencer.',
          'A conta: em Sua conta, no painel, escolha excluir e confirme. São apagadas as apresentações, as imagens, as salas, os resumos, os relatórios, as denúncias sobre as suas palestras, o convite, o registro da conta e o login.',
          'Se a exclusão parar no meio, as apresentações, as salas e o registro da conta são apagados mesmo assim, em alguns dias. O login é a última etapa e depende da página aberta: se ela for fechada antes, e-mail e nome continuam guardados até quem mantém o site apagar.',
          'Uma conta bloqueada que é excluída deixa só o registro do bloqueio, sem nome nem e-mail.',
        ],
        text: [
          'Apagar não alcança cópias que já estão em outros aparelhos. As imagens dos slides podem ficar por até um ano nos navegadores que as viram e nas cópias temporárias que aceleram a entrega do site.',
          'Cópias de segurança feitas por quem mantém o site ficam fora desse processo automático e precisam ser apagadas por essa pessoa.',
        ],
      },
      {
        title: 'Registros de funcionamento',
        text: [
          'Para manter o site no ar, anotamos, em cada acesso, a parte do site usada, se deu certo e quanto demorou. Esse registro pode apontar para uma sala, mas não tem o código dela, e-mail, conta, endereço IP nem identificação de quem participa.',
        ],
      },
      {
        title: 'Seus direitos pela LGPD',
        text: [
          'Você pode perguntar o que há sobre você, pedir correção ou exclusão e saber com quem é compartilhado. Boa parte você vê e apaga no painel. Para o resto, use o contato de quem mantém o site.',
        ],
      },
    ],
  },
  visits: {
    intro:
      'O SlideZap guarda o mínimo para a palestra funcionar. Não há anúncios. As visitas às páginas públicas são contadas, e só as de quem aceita.',
    noOtherCookies: 'O SlideZap não usa outros cookies.',
    otherCookies: 'Os únicos outros cookies são os da contagem de visitas, explicada abaixo.',
    section: {
      title: 'Contagem de visitas',
      text: [
        'Nas páginas públicas, como a inicial, contamos quantas visitas o site recebe, quais páginas são vistas, de onde a pessoa chegou, o tipo de aparelho e a região aproximada. A contagem só começa se você aceitar. Se recusar, nada é enviado.',
        'Se você aceitar, um serviço de estatística de outra empresa recebe esses dados junto com o endereço IP e guarda no seu navegador cookies que distinguem um visitante do outro, por até 6 meses depois da última visita. Os recursos de publicidade ficam desligados.',
        'Ficam sempre de fora: a plateia, o telão, o controle no celular, o cadastro, o painel e as denúncias.',
        'Para mudar de ideia, use Contagem de visitas no fim de qualquer página pública. Ao recusar, esses cookies são apagados na hora. A sua resposta fica guardada neste navegador.',
      ],
      link: {
        text: 'Como esse serviço usa os dados',
        href: 'https://www.google.com/policies/privacy/partners/',
      },
    },
  },
  terms: {
    title: 'Termos de uso',
    description: 'As regras para usar o SlideZap, apresentando ou assistindo.',
    intro:
      'O SlideZap é um serviço gratuito e de código aberto para palestras. Ao usar, você concorda com as regras abaixo.',
    sections: [
      {
        title: 'O serviço',
        text: [
          'É oferecido como está, sem cobrança e sem garantia de funcionar sempre. Pode ficar fora do ar, mudar, limitar o uso ou ser encerrado. Guarde o seu PDF e não dependa só dele para algo que não pode falhar.',
        ],
        list: [
          'Cada conta guarda até 10 apresentações, de até 25 MB e 120 slides.',
          'Uma sala no ar por vez e até 10 salas por dia, com até 300 celulares cada.',
          'Quando o limite gratuito do dia chega perto do fim, salas novas param de abrir até as 21h de Brasília.',
          'Imagens sem uso por 90 dias são apagadas.',
        ],
      },
      {
        title: 'O que não pode',
        list: [
          'Golpe, captura de senhas ou dados, links enganosos ou programas maliciosos.',
          'Conteúdo ilegal, de ódio, assédio, ameaça ou exposição de outras pessoas.',
          'Material de terceiros sem autorização.',
          'Tentar burlar limites, acessar o que não é seu ou sobrecarregar o serviço.',
        ],
      },
      {
        title: 'Seu conteúdo',
        text: [
          'Os slides, links, notas e perguntas do quiz continuam seus. Você responde pelo que envia e mostra, e autoriza o serviço a guardar e exibir esse material para a sua palestra. Lembre que a plateia vê os slides já mostrados e os links deles e, se você permitir, pode baixar esses slides em PDF no fim.',
        ],
      },
      {
        title: 'Quiz',
        text: [
          'O quiz é só diversão: o ranking não vale prêmio de valor, e quem apresenta não deve oferecer um.',
          'Quem joga escolhe um apelido, que aparece para a sala toda e, se chegar ao pódio, fica no relatório de quem apresenta por 12 meses. Não use o seu nome completo, o nome de outra pessoa nem algo ofensivo. Um apelido pode ser recusado.',
        ],
      },
      {
        title: 'Denúncias e bloqueio',
        text: [
          'Qualquer pessoa pode denunciar uma sala. Quem mantém o site pode tirar uma palestra do ar e bloquear a conta responsável, sem aviso, quando as regras forem descumpridas.',
        ],
      },
      {
        title: 'Encerrar o uso',
        text: [
          'Você pode excluir a conta quando quiser, em Sua conta, no painel. A política de privacidade diz o que é apagado.',
        ],
      },
    ],
  },
};

export default ptBR;
