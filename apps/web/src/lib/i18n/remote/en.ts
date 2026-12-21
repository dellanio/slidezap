import type { Messages } from './pt-BR.ts';

const en: Messages = {
  title: 'Remote',
  onAir: 'On air',
  reconnecting: 'Reconnecting',
  connecting: 'Connecting',
  inRoom: (count: number) => `${count} in the room`,
  of: (total: number) => `of ${total}`,
  next: 'Up next',
  lastSlide: 'This is the last slide',
  notes: 'Slide notes',
  noNotes: 'No notes on this slide.',
  reactions: (count: number) =>
    count === 1 ? '1 reaction in the last 10 s' : `${count} reactions in the last 10 s`,
  controls: 'Controls',
  blackout: 'Black screen',
  blackoutOn: 'On',
  poll: 'Poll',
  score: (up: number, down: number) => `${up} to ${down}`,
  qr: 'Enlarge QR',
  qrOn: 'Enlarged',
  pause: 'Pause',
  paused: 'Paused',
  back: 'Back',
  forward: 'Next',
  screenOffline: 'The big screen is offline. Use the keyboard or the clicker.',

  options: 'Options',
  optionsTitle: 'Room options',
  resetTimer: 'Reset timer',
  end: 'End room',
  endTitle: 'End the room?',
  endConfirm: 'Yes, end it now',
  endWarning:
    'The audience stops getting slides and the room cannot be reopened. Links stay online for 7 days.',

  wakeUnsupported: 'This browser cannot keep the screen on. Turn off auto-lock on the phone.',
  understood: 'Got it',

  endedTitle: 'Room ended',
  endedText: 'The links stay online for 7 days.',
  replacedTitle: 'Another phone took over',
  replacedText: 'To control from here again, create another remote QR on the panel and scan it.',
  unauthorizedTitle: 'Phone not paired',
  unauthorizedText:
    "On the panel, in the open room, create the remote QR and scan it with this phone's camera.",
  missingTitle: 'Room not found',
  missingText: 'Check on the panel that the room is open and create another remote QR.',
  goneTitle: 'Room offline',
  goneText: 'Open a new room on the panel and create the remote QR.',
  pairFailedTitle: 'Could not pair',
  pairExpired: 'This QR expired or was already used. Create another one on the panel and scan it.',
  pairOffline: "No connection. Check the phone's internet and try again.",
  retry: 'Try again',
};

export default en;
