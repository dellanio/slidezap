import type { Messages } from './pt-BR.ts';

const en: Messages = {
  pairTitle: 'Open the big screen',
  stageTitle: 'Big screen',
  pairLead: 'Use the room code and the screen PIN shown on the presenter panel.',
  codeLabel: 'Room code',
  codeHint: '4 letters or numbers',
  pinLabel: 'Screen PIN',
  pinHint: '6 digits, created on the panel',
  submit: 'Open big screen',
  submitting: 'Opening…',
  codeAmbiguous: 'The code never uses 0, O, 1, I or L. Check the panel.',
  codeInvalid: 'The code has only letters and numbers. Check the panel.',
  codeLength: 'The code has 4 characters. Check the panel.',
  pinLength: 'The PIN has 6 digits. Check the panel.',
  noAccess: 'This browser has no access to the room. Create a new PIN on the panel and type it.',
  notFound: 'We could not find that room. Check the code on the panel.',
  gone: 'This room is no longer online. Open a new one on the panel and use its code.',
  offline: 'No connection. Check the internet on this computer and try again.',

  call: 'Point your camera and follow on your phone',
  callLast: 'Point your camera and take the links from this talk',
  noAccount: 'No account and no app',
  scanLabel: 'QR code to follow the talk',
  pollOpen: 'Poll open',
  pollClosed: 'Poll closed',
  blackout: 'Black screen',
  position: (number: number, total: number, title: string) =>
    `Slide ${number} of ${total}: ${title}`,
  connecting: 'Connecting the big screen…',
  reconnecting: 'Reconnecting',
  noConnection:
    'Check the internet on this computer. The big screen keeps trying; there is no need to reload.',
  fullscreen: 'Full screen',
  leaveFullscreen: 'Leave full screen',
  extra: (count: number) => `+${count}`,
  reactionCount: (count: number) => (count === 1 ? '1 reaction' : `${count} reactions`),

  saving: (stored: number, total: number) => `Saving slides: ${stored} of ${total}`,
  savingLabel: 'Slides saved on this computer',
  offlineReady: 'Ready to go without internet',
  noSpace: 'No room to save the slides. The big screen goes on with internet.',
  storageBlocked: 'This browser does not save the slides. The big screen needs internet.',

  endedTitle: 'Thanks for following',
  linksUntil: (date: string) => `The links stay online until ${date}.`,
  endedText: 'This room is closed.',
  replacedTitle: 'Another screen took over',
  replacedText: 'Only one screen stays on at a time. To use this one again, create a new PIN.',
  missingTitle: 'Room not found',
  goneTitle: 'Room offline',
  pairAgain: 'Type code and PIN',
};

export default en;
