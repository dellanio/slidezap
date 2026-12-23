export interface Section {
  title: string;
  text?: string[];
  list?: string[];
}

export interface Document {
  title: string;
  description: string;
  intro: string;
  sections: Section[];
}

export interface Places {
  /** Where the server of the site is, or nothing when it runs at Cloudflare. */
  server: string;
  /** Cloudflare's proxy stands in front of that server. */
  proxied: boolean;
}

export interface Messages {
  contactTitle: string;
  /** Comes before the address. */
  contact: string;
  contactMissing: string;
  report: string;
  privacy: (places: Places) => Document;
  terms: Document;
}

const host = (server: string) => (server ? `No servidor do site, em ${server}` : 'Na Cloudflare');

const ptBR: Messages = {
  contactTitle: 'Quem mantém este site',
  contact:
    'Quem publicou esta instalação do SlideZap responde por ela. Para falar com essa pessoa, escreva para',
  contactMissing:
    'Quem publicou esta instalação do SlideZap responde por ela. O e-mail de contato ainda não foi informado.',
  report: 'Denunciar uma sala',
  privacy: ({ server, proxied }) => ({
    title: 'Política de privacidade',
    description: 'O que o SlideZap guarda, onde, por quanto tempo e como apagar.',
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
          'O endereço IP não é guardado pelo SlideZap. Ele é usado de passagem para limitar duas coisas: tentativas de códigos de sala que não existem e denúncias.',
          'Uma denúncia guarda a sala, o motivo e o texto escrito, e nada sobre quem enviou.',
        ],
      },
      {
        title: 'Quem apresenta: o que é guardado e onde',
        list: [
          'No Firebase Authentication, do Google: e-mail, nome, senha (guardada e protegida pelo Google; o servidor do SlideZap nunca a recebe) e, com login do Google, o perfil básico da conta Google.',
          'No Cloud Firestore, do Google, em São Paulo: situação da conta, datas e contagens de uso; apresentações (títulos, títulos dos slides, ajustes, links, notas, perguntas e respostas do quiz); palestras (código, título, datas, resumo e relatório, com contagens e os rótulos dos links e, depois de um quiz, as perguntas e os apelidos do pódio); denúncias sobre as suas palestras.',
          'Também no Firestore: convites, como um resumo criptográfico (SHA-256) do e-mail e a conta que o usou. O endereço em si não é guardado.',
          `${host(server)}: as imagens dos slides. O PDF nunca sai do seu computador.`,
          `${host(server)}, enquanto a sala existe: uma cópia da apresentação (slides, links, notas, quiz e seu nome de exibição), o identificador da conta, os dados da plateia descritos acima e resumos criptográficos dos códigos de pareamento.`,
          `${host(server)}: contagem diária de requisições e o tamanho de cada apresentação.`,
        ],
        text: [
          'As notas, os slides ainda não mostrados e a resposta certa de uma pergunta do quiz ainda não revelada nunca são enviados à plateia.',
          'Quando alguém cola o link de uma sala aberta em um aplicativo como o WhatsApp, o aplicativo lê o título da palestra para montar o cartão do link. Essa cópia fica na conversa e não é apagada com a sala. O cartão não leva slides nem o seu nome.',
        ],
      },
      {
        title: 'Fornecedores e outros países',
        text: [
          server
            ? `O serviço usa Google Firebase (login e banco de dados) e um servidor em ${server} (entrega do site, sala ao vivo e imagens). O banco de dados fica em São Paulo, mas o login do Firebase funciona no mundo todo, então dados são processados também fora do Brasil. Os fornecedores mantêm registros próprios, segundo as políticas deles.`
            : 'O serviço usa Google Firebase (login e banco de dados) e Cloudflare (entrega do site, sala ao vivo e imagens). O banco de dados fica em São Paulo, mas o login do Firebase e a rede da Cloudflare funcionam no mundo todo, então dados podem ser processados fora do Brasil. Os dois também mantêm registros próprios, segundo as políticas deles.',
          ...(server && proxied
            ? [
                'A rede da Cloudflare fica entre o seu navegador e esse servidor, para proteger o site e acelerar a entrega. O que você recebe do SlideZap e envia a ele passa por ela: páginas, slides, votos e o que acontece na sala. Ela também vê o seu endereço IP, funciona no mundo todo e mantém registros próprios, segundo as políticas dela. A sua senha não passa por ela: vai do navegador direto para o Google.',
              ]
            : []),
          'Os e-mails de confirmação e de recuperação de senha são enviados pelo Firebase.',
        ],
      },
      {
        title: 'Por quanto tempo',
        list: [
          'Conta e apresentações: até você apagar.',
          'Imagens dos slides: apagadas depois de 90 dias sem uso. Links e notas ficam, e dá para enviar o PDF de novo.',
          'Sala aberta e sem uso: encerra sozinha depois de 7 dias.',
          'Página de links e dados da sala: 7 dias depois de encerrar. Se o resumo ainda não pôde ser salvo, até mais 7 dias.',
          'Resumos e relatórios das palestras, com os apelidos do pódio de um quiz: 12 meses.',
          'Denúncias: até a conta denunciada ser excluída. Não vencem sozinhas.',
          'Convites: até serem retirados ou até a conta que os usou ser excluída.',
          'Contagens diárias de uso: cerca de 30 dias.',
        ],
        text: [
          'O que venceu é apagado por uma rotina diária que trata poucos itens por vez, então pode levar alguns dias a mais.',
        ],
      },
      {
        title: 'Cookies e o que fica no seu aparelho',
        list: [
          'Em qualquer página: o idioma escolhido.',
          'Plateia: o identificador sorteado para cada sala.',
          'Telão: as imagens dos slides, os títulos, os links, a posição da palestra e os arquivos da própria página, para continuar sem internet. Os dados da palestra são apagados quando o telão vê a sala encerrada.',
          'Telão: o tema em uso. Controle no celular: o tamanho das notas.',
          'Telão e controle no celular: um cookie com a chave daquela sala, que vale por até 7 dias. O SlideZap não usa outros cookies.',
          'Quem apresenta: a sessão de login do Firebase; a impressão digital (um resumo criptográfico) dos PDFs já enviados, para retomar um envio; o PIN ou o QR de pareamento, só enquanto a aba está aberta; o horário do último e-mail de confirmação; e, durante uma exclusão de conta, a marca de que ela está em andamento.',
        ],
        text: [
          'Se você usar o login do Google, a janela do Google pode guardar os cookies dela. Limpar os dados do navegador apaga o que está no seu aparelho.',
        ],
      },
      {
        title: 'Como apagar',
        list: [
          'Uma palestra: apagar a sala remove na hora a sala ao vivo, a página de links, o resumo e o relatório, com os apelidos do pódio.',
          'Uma apresentação: remove imagens, links, notas e quiz. Palestras já feitas mantêm a própria cópia dos links até a página vencer.',
          'A conta: em Sua conta, no painel, escolha excluir e confirme. São apagadas as apresentações, as imagens, as salas, os resumos, os relatórios, as denúncias sobre as suas palestras, o convite, o registro da conta e o login.',
          'Se a exclusão parar no meio, a rotina diária termina a parte do servidor. O login só é apagado pelo seu navegador; se ele não chegar a essa etapa, e-mail e nome ficam no Firebase até quem mantém o site apagar.',
          'Uma conta bloqueada que é excluída deixa um registro com o identificador da conta e a palavra “bloqueada”.',
        ],
        text: [
          `Apagar não alcança cópias que já estão em outros aparelhos. As imagens dos slides podem ficar no cache de navegadores que as viram${server && !proxied ? '' : ', e da rede da Cloudflare,'} por até um ano.`,
          'Cópias de segurança feitas por quem mantém o site ficam fora desse processo automático e precisam ser apagadas por essa pessoa.',
        ],
      },
      {
        title: 'Registros do servidor',
        text: [
          'Para cada pedido, o servidor anota o tipo de rota, o resultado, a duração e, no máximo, um identificador interno da sala sem o código. Não anota e-mail, conta, IP, código, PIN nem identificador de participante.',
        ],
      },
      {
        title: 'Seus direitos pela LGPD',
        text: [
          'Você pode perguntar o que há sobre você, pedir correção ou exclusão e saber com quem é compartilhado. Boa parte você vê e apaga no painel. Para o resto, use o contato de quem mantém o site.',
        ],
      },
    ],
  }),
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
          'Cada conta guarda até 3 apresentações, de até 25 MB e 120 slides.',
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
          'Os slides, links, notas e perguntas do quiz continuam seus. Você responde pelo que envia e mostra, e autoriza o serviço a guardar e exibir esse material para a sua palestra. Lembre que a plateia vê os slides já mostrados e os links deles.',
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
