import type { Messages } from './pt-BR.ts';

const en: Messages = {
  brand: 'SlideZap',
  language: 'Language',
  mainMenu: 'Main menu',
  footerMenu: 'About this site',
  languageNames: { 'pt-BR': 'Português', en: 'English' },
  close: 'Close',
  privacy: 'Privacy',
  terms: 'Terms of use',
  on: 'On',
  off: 'Off',
  live: 'Live',
  agree: 'Agree',
  disagree: 'Disagree',
  pollResult: 'Poll result',
  votes: (count: number) => (count === 1 ? '1 vote' : `${count} votes`),
  react: 'React',
  reactions: {
    clap: 'Applause',
    heart: 'Love it',
    idea: 'Good idea',
    laugh: 'Haha',
    wow: 'Wow',
    doubt: 'Question',
  },
  slide: (number: number) => `Slide ${number}`,
  noImage: 'No image',
  qrCode: 'QR code',
  timer: {
    label: 'Timer',
    planned: (minutes: number) => `of ${minutes} min`,
    ahead: (minutes: number) => `${minutes} min ahead`,
    behind: (minutes: number) => `${minutes} min behind`,
    onTime: 'On time',
  },
};

export default en;
