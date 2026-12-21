import type { Messages } from './pt-BR.ts';

const en: Messages = {
  headTitle: 'SlideZap: your audience follows the slides',
  howItWorks: 'How it works',
  signIn: 'Sign in',
  headline: 'Your audience follows the slides and takes the links home.',
  lead: 'Upload the PDF, open the room and run everything from your phone. The audience joins by QR code, with no account.',
  create: 'Create a presentation',
  codeLabel: 'I have a code',
  codeSubmit: 'Join the room',
  codeAmbiguous: 'Codes never use 0, O, 1, I or L. Check the screen.',
  codeInvalid: 'Codes only use letters and numbers. Check the screen.',
  codeLength: 'Codes have 4 characters. Check the screen.',
  exampleSlideTitle: 'Shade is infrastructure',
  steps: {
    upload: { title: 'Upload the PDF', text: 'Slides and links come out of the file.' },
    open: { title: 'Open the room', text: 'A QR code takes the audience to the slide.' },
    control: { title: 'Control from your phone', text: 'Advance, point and open polls.' },
  },
  free: 'Free, with no ads.',
  privacyTitle: 'Privacy policy',
  termsTitle: 'Terms of use',
  reportTitle: 'Report a room',
  maintainer: (email: string) => `Who runs this site: ${email || 'contact to be defined'}`,
};

export default en;
