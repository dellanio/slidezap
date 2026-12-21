import type { ReactionKind } from '@slidezap/protocol';

const reactions: Record<ReactionKind, string> = {
  clap: 'Palmas',
  heart: 'Amei',
  idea: 'Boa ideia',
  laugh: 'Haha',
  wow: 'Uau',
  doubt: 'Dúvida',
};

const ptBR = {
  brand: 'SlideZap',
  language: 'Idioma',
  mainMenu: 'Menu principal',
  footerMenu: 'Informações do site',
  languageNames: { 'pt-BR': 'Português', en: 'English' },
  close: 'Fechar',
  privacy: 'Privacidade',
  terms: 'Termos de uso',
  reportRoom: 'Denunciar esta sala',
  page: {
    notFoundTitle: 'Página não encontrada',
    notFoundBody: 'Confira o endereço. Se você tem o código de uma sala, digite na página inicial.',
    errorTitle: 'Algo falhou',
    errorBody: 'Recarregue a página. Se continuar, tente de novo em instantes.',
    home: 'Ir para a página inicial',
    reload: 'Recarregar a página',
  },
  on: 'Ligado',
  off: 'Desligado',
  live: 'Ao vivo',
  agree: 'Concordo',
  disagree: 'Discordo',
  pollResult: 'Resultado da votação',
  votes: (count: number) => (count === 1 ? '1 voto' : `${count} votos`),
  react: 'Reagir',
  reactions,
  slide: (number: number) => `Slide ${number}`,
  noImage: 'Sem imagem',
  qrCode: 'Código QR',
  timer: {
    label: 'Cronômetro',
    planned: (minutes: number) => `de ${minutes} min`,
    ahead: (minutes: number) => `${minutes} min adiantado`,
    behind: (minutes: number) => `${minutes} min atrasado`,
    onTime: 'No tempo',
  },
};

export type Messages = typeof ptBR;
export default ptBR;
