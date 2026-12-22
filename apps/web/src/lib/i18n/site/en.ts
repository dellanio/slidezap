import type { Messages } from './pt-BR.ts';

const en: Messages = {
  headTitle: 'SlideZap: your audience follows the slides',
  description:
    'Upload the PDF, open the room and run it from your phone. The audience follows the slide, reacts, votes and takes the links home, with no account. Free and open source.',
  ogLocale: 'en_US',
  howItWorks: 'How it works',
  signIn: 'Sign in',
  headline: 'Your audience follows the slides and takes the links home.',
  lead: 'Upload the PDF, open the room and run everything from your phone. The audience joins by QR code, with no account.',
  create: 'Create a presentation',
  inviteOnly: 'For now, speakers need an invitation to sign up.',
  codeLabel: 'I have a code',
  codeSubmit: 'Join the room',
  codeAmbiguous: 'Codes never use 0, O, 1, I or L. Check the screen.',
  codeInvalid: 'Codes only use letters and numbers. Check the screen.',
  codeLength: 'Codes have 4 characters. Check the screen.',
  example: {
    title: 'Shade is infrastructure',
    lines: ['Shade is', 'infra-', 'structure'],
    caption: ['A tree on the sidewalk matters', 'as much as a lamp post.'],
  },
  steps: {
    upload: { title: 'Upload the PDF', text: 'Slides and links come out of the file.' },
    open: { title: 'Open the room', text: 'A QR code takes the audience to the slide.' },
    control: { title: 'Control from your phone', text: 'Advance, point and open polls.' },
  },
  free: 'Free, with no ads.',
  openSource: 'Open source on GitHub',
  speakers: {
    title: 'For speakers',
    pdf: 'The PDF never leaves your computer: only the slide images and the links are sent.',
    notes: 'Your notes show on your phone only.',
    offline: 'If the internet drops, the big screen goes on with the keyboard or the clicker.',
    summary: 'At the end you get a summary, and the audience keeps the links for 7 days.',
    limits: (decks: number, megabytes: number, slides: number, phones: number) =>
      `Each account keeps up to ${decks} presentations, of up to ${megabytes} MB and ${slides} slides. A room holds up to ${phones} phones.`,
  },
  report: {
    title: 'Report a room',
    description: 'Tell whoever runs SlideZap about a room with a scam, abuse or misused material.',
    lead: 'Saw a scam, something offensive or material used without permission? Tell us here. We do not ask for your name or e-mail.',
    code: 'Room code',
    reason: 'Reason',
    reasons: {
      phishing: 'Scam or misleading link',
      offensive: 'Offensive content',
      copyright: 'Material used without permission',
      other: 'Something else',
    },
    details: 'What happened (optional)',
    detailsHint: 'Do not write personal data, yours or anyone else’s.',
    count: (used: number, max: number) => `${used} of ${max} characters`,
    send: 'Send report',
    sending: 'Sending…',
    missingReason: 'Choose a reason.',
    sentTitle: 'Report sent',
    sentBody: 'Thank you for telling us. Whoever runs the site will look into it.',
    home: 'Go to the home page',
    notFound: 'We could not find that room. Check the code.',
    gone: 'That room is no longer online. There is nothing left to report here.',
    tooMany: 'Too many attempts. Wait a minute and try again.',
    offline: 'No connection. Check your internet and try again.',
    failed: 'Could not send it now. Try again in a moment.',
  },
};

export default en;
