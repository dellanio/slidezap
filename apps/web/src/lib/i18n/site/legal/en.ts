import type { Messages } from './pt-BR.ts';

const host = (server: string) =>
  server ? `On the server of the site, at ${server}` : 'At Cloudflare';

const en: Messages = {
  contactTitle: 'Who runs this site',
  contact:
    'Whoever published this installation of SlideZap is responsible for it. To reach them, write to',
  contactMissing:
    'Whoever published this installation of SlideZap is responsible for it. A contact e-mail has not been given yet.',
  report: 'Report a room',
  privacy: ({ server, proxied }) => ({
    title: 'Privacy policy',
    description: 'What SlideZap stores, where, for how long and how to delete it.',
    intro:
      'SlideZap keeps as little as a talk needs. There are no ads and no advertising or analytics trackers.',
    sections: [
      {
        title: 'The audience',
        text: [
          'The audience creates no account and is never asked for a name or an e-mail. The only thing asked for is a nickname, and only of who chooses to play a quiz.',
          'The browser makes up an identifier for each room. It is used to count devices and to keep one vote per device and one click per link. Clearing the browser gives a new one.',
          'The live room stores that identifier with the times it was first and last seen, the vote and the links opened. Reactions are stored as totals, not per device. All of it is erased with the room; the speaker keeps numbers only and, after a quiz, the nicknames on the podium.',
          'Quiz: the speaker may open one. Whoever wants to play picks a nickname, stored with the room next to the made-up identifier, with the answers, the time each took and the points. The whole room sees the nickname on the ranking and the podium: do not use your full name if you would rather not be recognised.',
          'SlideZap does not store IP addresses. An address is used in passing to limit two things: guesses of room codes that do not exist, and abuse reports.',
          'A report keeps the room, the reason and the text typed, and nothing about who sent it.',
        ],
      },
      {
        title: 'Speakers: what is stored and where',
        list: [
          'In Firebase Authentication, by Google: e-mail, name, password (kept and protected by Google; the SlideZap server never receives it) and, with Google sign-in, the basic Google profile.',
          'In Cloud Firestore, by Google, in São Paulo: account status, dates and usage counts; presentations (titles, slide titles, settings, links, notes, quiz questions and answers); talks (code, title, dates, summary and report, with counts and link labels and, after a quiz, its questions and the nicknames on the podium); reports about your talks.',
          'Also in Firestore: invitations, as a cryptographic digest (SHA-256) of the e-mail and the account that used it. The address itself is not stored.',
          `${host(server)}: the slide images. The PDF never leaves your computer.`,
          `${host(server)}, while the room exists: a copy of the presentation (slides, links, notes, quiz and your display name), your account identifier, the audience data above and digests of the pairing codes.`,
          `${host(server)}: daily request counts and the size of each presentation.`,
        ],
        text: [
          'Notes, slides not yet shown and the right answer of a quiz question not yet revealed are never sent to the audience.',
          'When someone pastes the link of an open room into an app like WhatsApp, the app reads the title of the talk to build the card of the link. That copy stays in the conversation and is not deleted with the room. The card carries neither slides nor your name.',
        ],
      },
      {
        title: 'Providers and other countries',
        text: [
          server
            ? `The service uses Google Firebase (sign-in and database) and a server at ${server} (site delivery, live room and images). The database is in São Paulo, but Firebase sign-in operates worldwide, so data is also processed outside Brazil. The providers keep their own records, under their own policies.`
            : 'The service uses Google Firebase (sign-in and database) and Cloudflare (site delivery, live room and images). The database is in São Paulo, but Firebase sign-in and Cloudflare’s network operate worldwide, so data may be processed outside Brazil. Both also keep their own records, under their own policies.',
          ...(server && proxied
            ? [
                'Cloudflare’s network stands between your browser and that server, to protect the site and speed up its delivery. What you get from SlideZap and send to it goes through there: pages, slides, votes and what happens in the room. Cloudflare also sees your IP address, operates worldwide and keeps its own records, under its own policies. Your password does not go through it: it goes from the browser straight to Google.',
              ]
            : []),
          'Confirmation and password reset e-mails are sent by Firebase.',
        ],
      },
      {
        title: 'For how long',
        list: [
          'Account and presentations: until you delete them.',
          'Slide images: erased after 90 days without use. Links and notes stay, and the PDF can be sent again.',
          'An open room left idle: ends by itself after 7 days.',
          'Links page and room data: 7 days after the talk ends. If the summary could not be saved yet, up to 7 days more.',
          'Talk summaries and reports, with the nicknames on a quiz podium: 12 months.',
          'Abuse reports: until the reported account is deleted. They do not expire on their own.',
          'Invitations: until withdrawn, or until the account that used it is deleted.',
          'Daily usage counts: about 30 days.',
        ],
        text: [
          'Expired data is removed by a daily job that handles a few items at a time, so it may take a few days more.',
        ],
      },
      {
        title: 'Cookies and what stays on your device',
        list: [
          'On any page: the language you chose.',
          'Audience: the identifier made up for each room.',
          'Big screen: the slide images, titles, links, the position of the talk and the files of the page itself, so it goes on without internet. The talk data is erased when the screen sees the room end.',
          'Big screen: the theme in use. Phone control: the size of the notes.',
          'Big screen and phone control: a cookie with the key of that room, good for up to 7 days. SlideZap uses no other cookies.',
          'Speaker: the Firebase sign-in session; a fingerprint (a cryptographic digest) of the PDFs already sent, to resume an upload; the pairing PIN or QR, only while the tab is open; the time of the last confirmation e-mail; and, during an account deletion, a mark that it is under way.',
        ],
        text: [
          'If you use Google sign-in, the Google window may keep its own cookies. Clearing the browser data erases what is on your device.',
        ],
      },
      {
        title: 'How to delete',
        list: [
          'A talk: deleting the room erases the live room, the links page, the summary and the report, podium nicknames included, at once.',
          'A presentation: removes images, links, notes and quiz. Talks already given keep their own copy of the links until their page expires.',
          'The account: in Your account, in the panel, choose delete and confirm. Presentations, images, rooms, summaries, talk reports, abuse reports about your talks, your invitation, the account record and the sign-in are erased.',
          'If the deletion stops halfway, the daily job finishes the server part. Only your browser erases the sign-in; if it never gets to that step, e-mail and name stay in Firebase until whoever runs the site removes them.',
          'A blocked account that is deleted leaves a record with the account identifier and the word “blocked”.',
        ],
        text: [
          `Deleting cannot reach copies already on other devices. Slide images may stay in the caches of browsers that saw them${server && !proxied ? '' : ', and of Cloudflare’s network,'} for up to a year.`,
          'Backups made by whoever runs the site are outside this automatic process and must be deleted by them.',
        ],
      },
      {
        title: 'Server logs',
        text: [
          'For each request the server writes the kind of route, the result, the duration and at most an internal room identifier without the code. It writes no e-mail, account, IP, code, PIN or participant identifier.',
        ],
      },
      {
        title: 'Your rights under the LGPD',
        text: [
          'You may ask what is held about you, have it corrected or deleted and ask who it is shared with. Much of it you can see and delete in the panel. For the rest, use the contact of whoever runs the site.',
        ],
      },
    ],
  }),
  terms: {
    title: 'Terms of use',
    description: 'The rules for using SlideZap, as a speaker or in the audience.',
    intro:
      'SlideZap is a free, open source service for talks. By using it you agree to these rules.',
    sections: [
      {
        title: 'The service',
        text: [
          'It is offered as is, at no charge and with no promise of always working. It may go offline, change, limit its use or be shut down. Keep your PDF, and do not rely on this alone for something that cannot fail.',
        ],
        list: [
          'Each account keeps up to 3 presentations, of up to 25 MB and 120 slides.',
          'One live room at a time and up to 10 rooms a day, with up to 300 phones each.',
          'When the free limit of the day is nearly used up, new rooms stop opening until 9 pm Brasília time.',
          'Images unused for 90 days are erased.',
        ],
      },
      {
        title: 'What is not allowed',
        list: [
          'Scams, capturing passwords or data, misleading links or malicious software.',
          'Illegal content, hate, harassment, threats or exposing other people.',
          'Other people’s material without permission.',
          'Trying to get around limits, to reach what is not yours or to overload the service.',
        ],
      },
      {
        title: 'Your content',
        text: [
          'Your slides, links, notes and quiz questions remain yours. You are responsible for what you send and show, and you allow the service to store and display that material for your talk. Remember that the audience sees the slides already shown and their links.',
        ],
      },
      {
        title: 'Quiz',
        text: [
          'The quiz is just for fun: the ranking is worth no prize of value, and the speaker should not offer one.',
          'Whoever plays picks a nickname, which the whole room sees and which, on the podium, stays in the speaker’s report for 12 months. Do not use your full name, somebody else’s name or anything offensive. A nickname may be refused.',
        ],
      },
      {
        title: 'Reports and blocking',
        text: [
          'Anyone may report a room. Whoever runs the site may take a talk off the air and block the account behind it, without notice, when the rules are broken.',
        ],
      },
      {
        title: 'Stopping',
        text: [
          'You may delete your account at any time, in Your account, in the panel. The privacy policy says what is erased.',
        ],
      },
    ],
  },
};

export default en;
