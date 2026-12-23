import type { Messages } from './pt-BR.ts';

const en: Messages = {
  contactTitle: 'Who runs this site',
  contact:
    'Whoever published this installation of SlideZap is responsible for it. To reach them, write to',
  contactMissing:
    'Whoever published this installation of SlideZap is responsible for it. A contact e-mail has not been given yet.',
  report: 'Report a room',
  privacy: {
    title: 'Privacy policy',
    description: 'What SlideZap stores, for how long and how to delete it.',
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
          'SlideZap does not store your IP address. It is used only in passing, to prevent abuse.',
          'A report keeps the room, the reason and the text typed, and nothing about who sent it.',
        ],
      },
      {
        title: 'Speakers',
        list: [
          'Of the account: e-mail, name, password (kept protected; SlideZap never sees it) and, if you sign in with Google, the basic profile of the Google account. Also the account status, dates and usage counts.',
          'Of the presentations: the slide images, the text and the colours read from them, how you chose to show them on phones, titles, settings, links, notes and the questions and answers of the quiz. The PDF never leaves your computer.',
          'While the room exists: a copy of the presentation and your display name, with the audience data above.',
          'Of the talks: code, title, dates, summary and report, with counts and link labels and, after a quiz, its questions and the nicknames on the podium.',
          'Reports about your talks.',
          'If you came by invitation: the record of the invitation, without the e-mail address.',
        ],
        text: [
          'Notes, slides not yet shown and the right answer of a quiz question not yet revealed are never sent to the audience.',
          'If you allow it, the audience can download, once the talk is over, a PDF of the slides they could already see on their phones. It is made on the device of whoever downloads it, from the same images. That copy stays with the person and is not deleted with the room. You choose when you send the PDF and can change it in the settings of the presentation.',
          'When someone pastes the link of an open room into an app like WhatsApp, the app reads the title of the talk to build the card of the link. That copy stays in the conversation and is not deleted with the room. The card carries neither slides nor your name.',
        ],
      },
      {
        title: 'Other companies and other countries',
        text: [
          'SlideZap uses services of other companies for sign-in, to keep the data and to host, protect and deliver the site. The data described here goes through them or is kept with them.',
          'When an account is created, one of them may check that a person is there, and not a robot. For that it reads signals of the browser and the IP address. SlideZap gets only the answer and does not keep it. The audience never goes through this.',
          'Those companies may log visits, with the IP address, under their own policies. Part of the data is processed outside Brazil, including in the United States.',
          'To know which companies they are, ask whoever runs this site.',
        ],
      },
      {
        title: 'For how long',
        list: [
          'Account and presentations: until you delete them.',
          'Slide images: erased after 90 days without use. The text read from the slides, the links and the notes stay, and the PDF can be sent again.',
          'An open room left idle: ends by itself after 7 days.',
          'Links page and room data: 7 days after the talk ends. If the summary could not be saved yet, up to 7 days more.',
          'Talk summaries and reports, with the nicknames on a quiz podium: 12 months.',
          'Abuse reports: until the reported account is deleted. They do not expire on their own.',
          'Invitations: until withdrawn, or until the account that used it is deleted.',
          'Daily usage counts: about 30 days.',
        ],
        text: ['Expired data is removed a little every day, so it may take a few days more.'],
      },
      {
        title: 'Cookies and what stays on your device',
        list: [
          'On any page: the language you chose.',
          'Audience: the identifier made up for each room.',
          'Big screen: the page itself, the slide images, titles, links and the position of the talk, so it goes on without internet. The talk data is erased when the screen sees the room end.',
          'Big screen: the theme in use. Phone control: the size of the notes.',
          'Big screen and phone control: a cookie that ties the device to that room, for up to 7 days. SlideZap uses no other cookies.',
          'Speaker: your sign-in session; a mark of the PDFs already sent, to resume an upload; the codes that connect the big screen and the control, only while the tab is open; the time of the last confirmation e-mail; and, during an account deletion, a mark that it is under way.',
        ],
        text: [
          'If you sign in with Google, the Google window may keep its own cookies. Clearing the browser data erases what is on your device.',
        ],
      },
      {
        title: 'How to delete',
        list: [
          'A talk: deleting the room erases the live room, the links page, the summary and the report, podium nicknames included, at once.',
          'A presentation: removes images, links, notes and quiz. Talks already given keep their own copy of the links until their page expires.',
          'The account: in Your account, in the panel, choose delete and confirm. Presentations, images, rooms, summaries, talk reports, abuse reports about your talks, your invitation, the account record and the sign-in are erased.',
          'If the deletion stops halfway, presentations, rooms and the account record are erased all the same, within a few days. The sign-in is the last step and needs the page open: if it is closed before that, e-mail and name stay until whoever runs the site removes them.',
          'A blocked account that is deleted leaves only the record of the block, with no name or e-mail.',
        ],
        text: [
          'Deleting cannot reach copies already on other devices. Slide images may stay for up to a year in the browsers that saw them and in the temporary copies that speed up the delivery of the site.',
          'Backups made by whoever runs the site are outside this automatic process and must be deleted by them.',
        ],
      },
      {
        title: 'Operation logs',
        text: [
          'To keep the site running, we note, for each visit, the part of the site used, whether it worked and how long it took. That record may point to a room, but it has no room code, e-mail, account, IP address or identification of who takes part.',
        ],
      },
      {
        title: 'Your rights under the LGPD',
        text: [
          'You may ask what is held about you, have it corrected or deleted and ask who it is shared with. Much of it you can see and delete in the panel. For the rest, use the contact of whoever runs the site.',
        ],
      },
    ],
  },
  visits: {
    intro:
      'SlideZap keeps as little as a talk needs. There are no ads. Visits to the public pages are counted, and only those of people who agree.',
    noOtherCookies: 'SlideZap uses no other cookies.',
    otherCookies: 'The only other cookies are those of the visit count, explained below.',
    section: {
      title: 'Visit count',
      text: [
        'On the public pages, such as the home page, we count how many visits the site gets, which pages are seen, where people came from, the kind of device and the rough region. The count only starts if you agree. If you refuse, nothing is sent.',
        'If you agree, a statistics service from another company gets this data along with the IP address, and keeps cookies in your browser that tell one visitor from another, for up to 6 months after the last visit. The advertising features stay off.',
        'Always left out: the audience, the big screen, the phone control, sign-up, the panel and abuse reports.',
        'To change your mind, use Visit count at the end of any public page. When you refuse, these cookies are erased at once. Your answer is kept in this browser.',
      ],
      link: {
        text: 'How that service uses the data',
        href: 'https://www.google.com/policies/privacy/partners/',
      },
    },
  },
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
          'Each account keeps up to 10 presentations, of up to 25 MB and 120 slides.',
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
          'Your slides, links, notes and quiz questions remain yours. You are responsible for what you send and show, and you allow the service to store and display that material for your talk. Remember that the audience sees the slides already shown and their links and, if you allow it, can download those slides as a PDF at the end.',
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
