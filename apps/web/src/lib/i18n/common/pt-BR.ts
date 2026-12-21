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
