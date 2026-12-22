/**
 * Validation of everything that comes from outside. Import from `@slidezap/protocol/schemas`:
 * the package index must stay free of valibot.
 */
import * as v from 'valibot';
import type {
  AdminTakedownRequest,
  DeckCreateRequest,
  DeckFinishRequest,
  DeckLink,
  DeckPatchRequest,
  DeckQuizRequest,
  DeleteAccountRequest,
  FlagRequest,
  PairRequest,
  PairStartRequest,
  RoomCreateRequest,
} from './api.js';
import { parseCode } from './code.js';
import { LIMITS } from './limits.js';
import { parseLinkUrl } from './links.js';
import { PODIUM_SIZES, QUIZ_LIMITS } from './quiz.js';
import { REACTION_KINDS, THEMES } from './types.js';
import type {
  AudienceMessage,
  MessageByRole,
  RemoteMessage,
  Role,
  ScreenMessage,
} from './types.js';

const SLIDE_PIXELS_MAX = 20_000;
const NOTE_KEY = /^(?:[1-9]|[1-9]\d|1[01]\d|120)$/;

const integer = (min: number, max: number) =>
  v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));
const slideNumber = integer(1, LIMITS.slidesPerDeck);
const text = (min: number, max: number) =>
  v.pipe(v.string(), v.trim(), v.minLength(min), v.maxLength(max));

/** 128 random bits in lower-case hex. */
const participantId = v.pipe(v.string(), v.regex(/^[0-9a-f]{32}$/));
const linkId = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{1,32}$/));
const documentId = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{1,64}$/));
const reactionKind = v.picklist(REACTION_KINDS);
const reactionCount = integer(1, LIMITS.reactionBurst);
const voteChoice = v.picklist(['up', 'down']);
const pairKind = v.picklist(['screen', 'remote']);
const roundId = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{1,32}$/));
const optionIndex = integer(0, QUIZ_LIMITS.maxOptions - 1);

// ---------------------------------------------------------------- WebSocket messages

const sync = v.strictObject({ type: v.literal('sync') });
const ping = v.strictObject({ type: v.literal('ping') });

const stageCommands = [
  v.strictObject({ type: v.literal('nav'), dir: v.picklist(['next', 'prev']) }),
  v.strictObject({ type: v.literal('goto'), slide: slideNumber }),
  v.strictObject({ type: v.literal('blackout'), on: v.boolean() }),
  v.strictObject({ type: v.literal('timerReset') }),
] as const;

/** Position on the slide, from 0 to 1. The bounds also shut out NaN and the infinities. */
const coordinate = v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(1));

export const audienceMessageSchema = v.variant('type', [
  v.strictObject({ type: v.literal('hello'), participantId }),
  v.strictObject({
    type: v.literal('react'),
    kind: reactionKind,
    count: v.optional(reactionCount),
  }),
  v.strictObject({ type: v.literal('vote'), choice: voteChoice }),
  v.strictObject({ type: v.literal('clickLink'), linkId }),
  // Any text passes: the room answers a bad nickname with the reason, not with silence.
  v.strictObject({ type: v.literal('quizJoin'), nick: v.string() }),
  v.strictObject({ type: v.literal('quizAnswer'), round: roundId, choice: optionIndex }),
  sync,
  ping,
]) satisfies v.GenericSchema<unknown, AudienceMessage>;

export const screenMessageSchema = v.variant('type', [
  ...stageCommands,
  v.strictObject({
    type: v.literal('ready'),
    cachedSlides: integer(0, LIMITS.slidesPerDeck),
    offlineSlide: v.optional(slideNumber),
  }),
  sync,
  ping,
]) satisfies v.GenericSchema<unknown, ScreenMessage>;

export const remoteMessageSchema = v.variant('type', [
  ...stageCommands,
  v.strictObject({ type: v.literal('qrExpand'), on: v.boolean() }),
  v.strictObject({ type: v.literal('share'), on: v.boolean() }),
  v.strictObject({ type: v.literal('poll'), open: v.boolean() }),
  v.strictObject({
    type: v.literal('pointer'),
    x: coordinate,
    y: coordinate,
    mode: v.picklist(['laser', 'spotlight']),
    tap: v.optional(v.boolean()),
  }),
  v.strictObject({ type: v.literal('pointer'), off: v.literal(true) }),
  v.strictObject({ type: v.literal('end') }),
  v.strictObject({ type: v.literal('quizStart') }),
  v.strictObject({ type: v.literal('quizPause'), on: v.boolean() }),
  v.strictObject({ type: v.literal('quizReveal') }),
  v.strictObject({ type: v.literal('quizNext') }),
  v.strictObject({ type: v.literal('quizEnd') }),
  sync,
  ping,
]) satisfies v.GenericSchema<unknown, RemoteMessage>;

const MESSAGE_SCHEMAS: { [R in Role]: v.GenericSchema<unknown, MessageByRole[R]> } = {
  audience: audienceMessageSchema,
  screen: screenMessageSchema,
  remote: remoteMessageSchema,
};

export function messageSchemaFor<R extends Role>(
  role: R,
): v.GenericSchema<unknown, MessageByRole[R]> {
  return MESSAGE_SCHEMAS[role];
}

// ---------------------------------------------------------------- HTTP request bodies

const deckTitle = text(1, LIMITS.deckTitle);
const plannedMinutes = v.nullable(integer(1, LIMITS.plannedMinutes));

const linkUrl = v.pipe(
  v.string(),
  v.transform(parseLinkUrl),
  v.string('Only http and https links without credentials are accepted'),
);

const deckLink = v.strictObject({
  id: linkId,
  slide: slideNumber,
  label: text(1, LIMITS.linkLabel),
  url: linkUrl,
  active: v.boolean(),
}) satisfies v.GenericSchema<unknown, DeckLink>;

const deckLinks = v.pipe(
  v.array(deckLink),
  v.maxLength(LIMITS.linksPerDeck),
  v.check((links) => new Set(links.map((l) => l.id)).size === links.length, 'Repeated link id'),
);

/** Checked before `v.record`, which would let arrays through and silently drop `__proto__`. */
const notes = v.pipe(
  v.custom<Record<string, unknown>>(
    (input) =>
      typeof input === 'object' &&
      input !== null &&
      !Array.isArray(input) &&
      Object.keys(input).every((key) => NOTE_KEY.test(key)),
    'Notes are keyed by slide number',
  ),
  v.record(v.string(), v.pipe(v.string(), v.maxLength(LIMITS.notesPerSlide))),
);

const deckSettings = v.strictObject({
  theme: v.picklist(THEMES),
  reactions: v.pipe(
    v.array(reactionKind),
    v.minLength(1),
    v.maxLength(LIMITS.reactionsPerDeck),
    v.check((kinds) => new Set(kinds).size === kinds.length, 'Repeated reaction'),
  ),
});

export const deckCreateSchema = v.strictObject({
  title: deckTitle,
  slideCount: slideNumber,
  plannedMinutes: v.optional(plannedMinutes),
}) satisfies v.GenericSchema<unknown, DeckCreateRequest>;

export const deckPatchSchema = v.pipe(
  v.strictObject({
    rev: integer(0, Number.MAX_SAFE_INTEGER),
    title: v.optional(deckTitle),
    plannedMinutes: v.optional(plannedMinutes),
    settings: v.optional(deckSettings),
    links: v.optional(deckLinks),
    notes: v.optional(notes),
  }),
  v.check((body) => Object.keys(body).some((key) => key !== 'rev'), 'Nothing to change'),
) satisfies v.GenericSchema<unknown, DeckPatchRequest>;

export const deckFinishSchema = v.strictObject({
  slides: v.pipe(
    v.array(
      v.strictObject({
        n: slideNumber,
        title: text(0, LIMITS.slideTitle),
        w: integer(1, SLIDE_PIXELS_MAX),
        h: integer(1, SLIDE_PIXELS_MAX),
      }),
    ),
    v.minLength(1),
    v.maxLength(LIMITS.slidesPerDeck),
    v.check((slides) => new Set(slides.map((s) => s.n)).size === slides.length, 'Repeated slide'),
  ),
}) satisfies v.GenericSchema<unknown, DeckFinishRequest>;

const quizRound = v.pipe(
  v.strictObject({
    id: roundId,
    question: text(1, QUIZ_LIMITS.question),
    options: v.pipe(
      v.array(text(1, QUIZ_LIMITS.option)),
      v.minLength(QUIZ_LIMITS.minOptions),
      v.maxLength(QUIZ_LIMITS.maxOptions),
      v.check((options) => new Set(options).size === options.length, 'Repeated option'),
    ),
    correct: optionIndex,
    seconds: integer(QUIZ_LIMITS.minSeconds, QUIZ_LIMITS.maxSeconds),
    basePoints: integer(QUIZ_LIMITS.minPoints, QUIZ_LIMITS.maxPoints),
  }),
  v.check((round) => round.correct < round.options.length, 'No such option'),
);

export const deckQuizSchema = v.strictObject({
  rev: integer(0, Number.MAX_SAFE_INTEGER),
  enabled: v.boolean(),
  podium: v.picklist(PODIUM_SIZES),
  rounds: v.pipe(
    v.array(quizRound),
    v.maxLength(QUIZ_LIMITS.rounds),
    v.check((rounds) => new Set(rounds.map((r) => r.id)).size === rounds.length, 'Repeated round'),
  ),
}) satisfies v.GenericSchema<unknown, DeckQuizRequest>;

export const roomCreateSchema = v.strictObject({
  deckId: documentId,
}) satisfies v.GenericSchema<unknown, RoomCreateRequest>;

export const pairStartSchema = v.strictObject({
  kind: pairKind,
}) satisfies v.GenericSchema<unknown, PairStartRequest>;

export const pairSchema = v.strictObject({
  /** Comes out normalized to upper case. */
  code: v.pipe(
    v.string(),
    v.transform((raw) => {
      const parsed = parseCode(raw);
      return parsed.ok ? parsed.code : null;
    }),
    v.string('Invalid room code'),
  ),
  kind: pairKind,
  /** The screen PIN or the remote token; the room compares it, so only the shape is checked. */
  secret: v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{6,128}$/)),
}) satisfies v.GenericSchema<unknown, PairRequest>;

export const httpVoteSchema = v.strictObject({ pid: participantId, choice: voteChoice });
export const httpReactSchema = v.strictObject({
  pid: participantId,
  kind: reactionKind,
  count: reactionCount,
});
export const httpClickSchema = v.strictObject({ pid: participantId, linkId });

export const flagSchema = v.strictObject({
  reason: v.picklist(['phishing', 'offensive', 'copyright', 'other']),
  details: v.optional(v.pipe(v.string(), v.maxLength(LIMITS.flagDetails))),
}) satisfies v.GenericSchema<unknown, FlagRequest>;

export const deleteAccountSchema = v.strictObject({
  confirm: v.literal('EXCLUIR'),
}) satisfies v.GenericSchema<unknown, DeleteAccountRequest>;

export const adminTakedownSchema = v.strictObject({
  roomId: documentId,
}) satisfies v.GenericSchema<unknown, AdminTakedownRequest>;

export type HttpVoteRequest = v.InferOutput<typeof httpVoteSchema>;
export type HttpReactRequest = v.InferOutput<typeof httpReactSchema>;
export type HttpClickRequest = v.InferOutput<typeof httpClickSchema>;
