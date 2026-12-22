import type { Messages } from './quiz.pt-BR.ts';

/** `1st`, `2nd`, `3rd`, `4th`, with the teens as `th`. */
function ordinal(number: number): string {
  const teens = number % 100 >= 11 && number % 100 <= 13;
  const suffix = teens ? 'th' : (['th', 'st', 'nd', 'rd'][number % 10] ?? 'th');
  return `${number}${suffix}`;
}

const points = (count: number) => (count === 1 ? '1 point' : `${count} points`);
const questions = (count: number) => (count === 1 ? '1 question' : `${count} questions`);
const seconds = (count: number) => (count === 1 ? '1 second' : `${count} seconds`);

const en: Messages = {
  title: 'Quiz',
  questionOf: (number: number, total: number) => `Question ${number} of ${total}`,
  questionCount: (count: number) => questions(count),
  timeLeft: 'Time left',
  secondsLeft: (count: number) => `${seconds(count)} left`,
  seconds: (count: number) => seconds(count),
  paused: 'Paused',
  timeUp: 'Time is up',
  options: 'Options',
  rightAnswer: 'Right answer',
  right: 'Right',
  answerCount: (count: number) => (count === 1 ? '1 answer' : `${count} answers`),
  ranking: 'Ranking',
  noScores: 'Nobody has scored yet.',
  podium: 'Podium',
  noPodium: 'Nobody scored.',
  place: (place: number) => ordinal(place),
  points: (count: number) => points(count),
  noPrize: 'A ranking just for fun, with no prize of value.',

  pickNickOnPhone: 'Pick a nickname on your phone',
  roomCode: (code: string) => `Room ${code}`,
  scanLabel: 'QR code to join the quiz',
  sayLobby: (count: number) => `Quiz with ${questions(count)}. Pick a nickname on your phone.`,
  sayStart: (number: number, total: number, time: number, question: string) =>
    `Question ${number} of ${total}, ${seconds(time)}. ${question}`,
  sayWarning: '5 seconds',
  sayPaused: 'Quiz paused',
  sayRight: (letter: string, option: string) => `Right answer: ${letter}, ${option}`,

  pickNick: 'Pick a nickname',
  nickLabel: 'Nickname',
  nickHint: '3 to 16 characters. Do not use your full name.',
  join: 'Join the quiz',
  joining: 'Joining…',
  joinFailed: 'Could not join. Try again.',
  nickTaken: 'This nickname is taken. Pick another one.',
  nickInvalid: 'Use 3 to 16 letters, numbers or spaces.',
  nickBlocked: 'This nickname is not allowed. Pick another one.',
  quizFull: 'The quiz is full. You can follow it on the big screen.',
  joinNow: 'A question is open. Join to answer it.',
  youAre: (nick: string) => `You joined as ${nick}`,
  ready: 'All set',
  waitFirst: 'Wait for the first question and watch the big screen.',
  waitNext: 'Wait for the next question.',
  answerHint: 'Tap an option. You cannot change it afterwards.',
  sending: 'Sending…',
  notSent: 'Your answer did not arrive. Tap again.',
  registered: 'Answer recorded. You cannot change it.',
  yourAnswer: 'Your answer',
  answered: 'Your answer was recorded. Wait for the right one.',
  notAnswered: 'You did not answer in time.',
  pausedHint: 'The presenter paused. Hold on.',
  youGotIt: 'You got it!',
  youMissed: 'Not this time',
  youSkipped: 'No answer',
  gained: (count: number) => `+${points(count)}`,
  standing: (place: number, score: number) =>
    `You are in ${ordinal(place)} place with ${points(score)}.`,
  finalStanding: (place: number, score: number) =>
    `You finished in ${ordinal(place)} place with ${points(score)}.`,
  you: 'you',
  seeSlides: 'See the slides',
  inProgress: 'Quiz in progress',
  backToQuiz: 'Back to the quiz',

  backToSlides: 'Slides',
  intro: 'The quiz takes the place of the slide on the big screen.',
  pollBlocks: 'A poll is open. Close it to start the quiz.',
  start: 'Start the quiz',
  waitPlayers: 'Ask the room to pick a nickname on their phones.',
  openFirst: 'Start the questions',
  openNext: 'Open the next question',
  pause: 'Pause',
  resume: 'Resume',
  reveal: 'Reveal the answer',
  toPodium: 'See the podium',
  leave: 'Leave the quiz',
  status: 'Quiz status',
  playerCount: (count: number) => (count === 1 ? '1 player' : `${count} players`),
  revealTitle: 'Reveal now?',
  revealWarning: (count: number) =>
    `There ${count === 1 ? 'is 1 second' : `are ${count} seconds`} left. Whoever has not answered gets no points.`,
  revealConfirm: 'Yes, reveal',
  leaveTitle: 'Leave the quiz?',
  leaveWarning: 'The big screen goes back to the slide. Points already won stay in the report.',
  leaveConfirm: 'Yes, leave the quiz',
};

export default en;
