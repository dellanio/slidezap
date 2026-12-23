import type { Messages } from './pt-BR.ts';

const en: Messages = {
  headTitle: 'SlideZap: your talk, live on the audience’s phones',
  description:
    'Your audience follows the slides on their phones, reacts, votes and gets the links on the spot. They join by QR code or by a WhatsApp link, with no app and no account. Free.',
  ogLocale: 'en_US',
  howItWorks: 'How it works',
  signIn: 'Sign in',
  headline: {
    lead: 'The audience already has a phone in hand.',
    punch: 'Put your talk inside it.',
    mark: 'inside it.',
  },
  lead: 'The audience scans the QR code on the big screen or opens the link you sent on WhatsApp. They react, vote and get the links you mention, in real time. And you run the slides from your phone, with your notes and the timer in hand.',
  create: 'Create a presentation',
  inviteOnly: 'For now, speakers need an invitation to sign up.',
  codeLabel: 'I have a code',
  codeSubmit: 'Join the room',
  codeAmbiguous: 'Codes never use 0, O, 1, I or L. Check the screen.',
  codeInvalid: 'Codes only use letters and numbers. Check the screen.',
  codeLength: 'Codes have 4 characters. Check the screen.',
  example: {
    deck: 'Cities that cool down',
    title: 'Shade is infrastructure',
    lines: ['Shade is', 'infra-', 'structure'],
    caption: ['A tree on the sidewalk matters', 'as much as a lamp post.'],
    next: {
      title: 'Where shade is missing',
      lines: ['Where shade', 'is missing'],
      caption: ['Extra degrees on the', 'sidewalk at noon.'],
      places: ['Square', 'Port', 'Center', 'Station'],
    },
    link: 'Street tree handbook',
    otherLink: 'Heat map of the city',
    notes: 'Tell the Flower Street story. Ask who has crossed the street because of the sun.',
    quiz: ['New asphalt', 'Painted wall', 'Large tree', 'Metal sign'],
  },
  demo: {
    title: 'What happens during the talk',
    slide: 'The slide changes',
    link: 'The link arrives',
    poll: 'The room votes',
    pause: 'Pause',
    play: 'Resume',
    speaker: 'Speaker',
    audience: 'Audience',
    picture: (scene: string) =>
      `The speaker’s laptop, with the big screen, and the audience’s phone, side by side. ${scene}.`,
  },
  pitch: 'Your audience follows everything on their phones.',
  pitchMark: 'on their phones.',
  moments: {
    title: 'Every talk has these moments',
    poll: {
      before: '“Any questions?” And the room goes quiet.',
      title: 'The room answers in seconds',
      text: 'Ask out loud, on any slide. The audience taps Agree or Disagree, and the score shows on the big screen.',
    },
    link: {
      before: 'Everyone raises a phone to take a picture of a link.',
      title: 'The link gets there by itself',
      text: 'It shows on the audience’s phones when you reach the slide. After the talk, it stays there for 7 days.',
    },
    reactions: {
      before: 'You look at the room and cannot tell if it is with you.',
      title: 'Reactions rise on the big screen',
      text: 'Applause, hearts and ideas show up right away. At the end, the report tells which slides moved the room the most and which links were opened.',
    },
    quiz: {
      before: 'The poll lives in another tab, behind another login.',
      title: 'All in the same presentation',
      text: 'Polls and the quiz open from the same remote as the slides. The audience installs nothing and creates no account, and you do not pay for it.',
    },
  },
  zap: {
    title: 'Send it on WhatsApp',
    text: 'Copy the link of the room and send it to the group. People in the last row, in the hallway or at home open it in the browser and see the same slide as you, at the same time.',
    group: 'Urban Planning class',
    members: '38 members',
    today: 'Today',
    field: 'Message',
    question: { from: 'Caio', text: 'What time does it start?' },
    speaker: 'Marina',
    message: 'We start in 5 minutes. Follow along here:',
    replies: {
      first: { from: 'Caio', text: 'I am in!' },
      second: { from: 'Bia', text: 'It works from the hallway too.' },
    },
    scenes: {
      title: 'The way of the link',
      send: 'You send the link',
      tap: 'Someone taps it',
      watch: 'And watches live',
    },
    picture: (scene: string) => `A phone with the group of the class on WhatsApp. ${scene}.`,
  },
  steps: {
    upload: { title: 'Upload the PDF', text: 'Slides and links come out of the file.' },
    open: {
      title: 'Call the audience',
      text: 'Show the QR code on the big screen or send the link on WhatsApp.',
    },
    control: {
      title: 'Control from your phone',
      text: 'Run the slides with your notes and the timer in hand.',
    },
  },
  free: 'Free, with no ads.',
  speakers: {
    title: 'Your phone is the remote',
    control:
      'Go forward or back, open a poll, point with the laser or black out the big screen, from anywhere in the room.',
    pdf: 'The PDF never leaves your computer: only the slide images, their text and the links are sent.',
    notes: 'Only you see the notes and the timer.',
    offline: 'If the internet drops, the big screen goes on with the keyboard or the clicker.',
    summary: 'At the end you get a summary, and the audience keeps the links for 7 days.',
    limits: (decks: number, megabytes: number, slides: number, phones: number) =>
      `Each account keeps up to ${decks} presentations, of up to ${megabytes} MB and ${slides} slides. A room holds up to ${phones} phones.`,
  },
  closing: {
    title: 'Your next talk fits in the audience’s phones',
  },
  questions: {
    title: 'Common questions',
    what: {
      question: 'What is SlideZap?',
      answer:
        'A free tool for talks and classes. The speaker uploads a PDF and runs the slides from a phone. The audience follows on theirs, reacts, votes and opens the links.',
    },
    account: {
      question: 'Does the audience need an account or an app?',
      answer:
        'No. They point the camera at the QR code on the big screen, or type the 4-character code, and the page opens in the browser. Only speakers have an account.',
    },
    whatsapp: {
      question: 'Can I send the presentation on WhatsApp?',
      answer:
        'Yes. With the room open, copy the link or tap Send on WhatsApp. Whoever gets it opens it in the browser and follows the slides live, from anywhere. Sound does not go through here: for people far away, use a call as well.',
    },
    remote: {
      question: 'How do I run the slides from my phone?',
      answer:
        'Open the room in the panel and scan the control QR code with your phone. It moves the slides, shows your notes and the time, points at the big screen and opens polls.',
    },
    formats: {
      question: 'Does it work with PowerPoint, Google Slides and Keynote?',
      answer:
        'Yes: export the presentation to PDF and upload the file. Animations and videos do not make it into the PDF.',
    },
    offline: {
      question: 'What if the internet drops during the talk?',
      answer:
        'The big screen has already stored every slide and goes on with the keyboard or the clicker. When the network is back, the phones catch up by themselves.',
    },
    price: {
      question: 'What does it cost, and what are the limits?',
      answer: (decks: number, megabytes: number, slides: number, phones: number) =>
        `It is free, with no ads. Each account keeps up to ${decks} presentations, of up to ${megabytes} MB and ${slides} slides, and a room takes up to ${phones} phones.`,
    },
    quiz: {
      question: 'Can I run live polls and a quiz?',
      answer:
        'Yes. Each slide can have a quick poll, with the result on the big screen. The quiz is optional and has timed questions, points and a podium.',
    },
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
  visits: {
    title: 'May we count your visit?',
    text: 'We use Google Analytics to learn which pages help. Only on the public pages, without ads, and only if you agree.',
    more: 'Learn more',
    yes: 'Accept',
    no: 'Refuse',
    change: 'Visit count',
  },
};

export default en;
