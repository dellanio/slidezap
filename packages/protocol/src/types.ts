/**
 * Shared contract between the server, the panel, the screen, the remote and the audience.
 * Types and plain constants only: no platform import, no validation library.
 */
import type { PhoneColors, PhoneContent, PhoneLayout, RoomPhone } from './phone.js';
import type {
  QuizAudienceMessage,
  QuizDeck,
  QuizRemoteMessage,
  QuizServerMessage,
} from './quiz.js';

export type Role = 'audience' | 'screen' | 'remote';

export const REACTION_KINDS = ['clap', 'heart', 'idea', 'laugh', 'wow', 'doubt'] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];
/** What a new presentation starts with. */
export const DEFAULT_REACTIONS: readonly ReactionKind[] = ['clap', 'heart', 'idea'];

export const THEMES = ['ultravioleta', 'escura'] as const;
export type Theme = (typeof THEMES)[number];

export type VoteChoice = 'up' | 'down';
export type PointerMode = 'laser' | 'spotlight';

/** One rendered slide. `h1280` and `h1920` are image hashes, and each hash is a capability. */
export interface SlideImage {
  n: number;
  title: string;
  w: number;
  h: number;
  h1280: string;
  h1920: string;
}

/** What the audience gets: hashes are null while the slide image is withheld. */
export interface PublicSlide {
  n: number;
  title: string;
  w: number;
  h: number;
  h1280: string | null;
  h1920: string | null;
  /** What a phone shows in place of the image. Only in rooms with a phone layout. */
  phone?: PhoneContent;
}

export interface PublicLink {
  id: string;
  slide: number;
  label: string;
  url: string;
}

/** Frozen copy of the deck taken when the room opens. Only active links are copied. */
export interface RoomDeck {
  deckId: string;
  title: string;
  author: string | null;
  plannedMinutes: number | null;
  theme: Theme;
  reactions: ReactionKind[];
  slides: SlideImage[];
  links: PublicLink[];
  notes: Record<string, string>;
  /** Only when the presentation has the quiz on and a round to ask. Never part of a view. */
  quiz?: QuizDeck;
  /** Only when the presenter chose a phone layout. */
  phone?: RoomPhone;
  /** The audience may take the slides it was shown away, once the talk is over. */
  download?: boolean;
}

export interface PollState {
  id: number;
  slide: number;
  open: boolean;
  up: number;
  down: number;
}

/** The whole mutable state of a live room. Serializable: it is stored as JSON. */
export interface RoomState {
  code: string;
  status: 'live' | 'ended';
  slide: number;
  totalSlides: number;
  maxSlideReached: number;
  /** Slides first shown while sharing was paused; their images stay withheld until shown while sharing. */
  withheld: number[];
  shareOn: boolean;
  blackout: boolean;
  qrExpanded: boolean;
  startedAt: number;
  /** Start of the stage timer. `timerReset` moves it to now. */
  timerStartedAt: number;
  poll: PollState | null;
  /** Id for the next poll; never reused inside a room. */
  nextPollId: number;
  publicUrl: string;
  endedAt: number | null;
  linksUntil: number | null;
}

export interface PublicState {
  status: 'live' | 'ended';
  code: string;
  deckId: string;
  title: string;
  author: string | null;
  theme: Theme;
  reactions: ReactionKind[];
  slide: number;
  maxSlideReached: number;
  shareOn: boolean;
  /** The presenter turned every screen black: no slide has its image meanwhile. */
  blackout: boolean;
  slides: PublicSlide[];
  links: PublicLink[];
  poll: PollState | null;
  linksUntil: number | null;
  /** How the phones draw the slides; absent when they show the image. */
  phone?: { layout: PhoneLayout; colors: PhoneColors };
  /** After the end, for the audience alone: the slides above may be saved as a file. */
  download?: true;
}

export interface StageState extends PublicState {
  qrExpanded: boolean;
  startedAt: number;
  timerStartedAt: number;
  plannedMinutes: number | null;
  publicUrl: string;
  totalSlides: number;
  deckImages: SlideImage[];
}

export interface PresenterState extends StageState {
  notesBySlide: Record<string, string>;
}

export interface ViewByRole {
  audience: PublicState;
  screen: StageState;
  remote: PresenterState;
}

/**
 * Shallow patch: a present key replaces the old value. `slidesAppend` and `linksAppend`
 * extend the lists, so moving to a new slide does not resend the released ones.
 */
export type Patch<V extends PublicState = PublicState> = Partial<V> & {
  slidesAppend?: PublicSlide[];
  linksAppend?: PublicLink[];
};

export type ReactionCounts = Partial<Record<ReactionKind, number>>;

export interface Metrics {
  connected: number;
  reactions10s: number;
  screenOnline: boolean;
  /** A big screen was paired with the room, whether or not it is online now. */
  screenPaired: boolean;
}

// ---------------------------------------------------------------- client -> server

export type AudienceMessage =
  | { type: 'hello'; participantId: string }
  | { type: 'react'; kind: ReactionKind; count?: number }
  | { type: 'vote'; choice: VoteChoice }
  | { type: 'clickLink'; linkId: string }
  | QuizAudienceMessage
  | { type: 'sync' }
  | { type: 'ping' };

export type StageCommand =
  | { type: 'nav'; dir: 'next' | 'prev' }
  | { type: 'goto'; slide: number }
  | { type: 'blackout'; on: boolean }
  | { type: 'timerReset' };

export type PointerMessage =
  | { type: 'pointer'; x: number; y: number; mode: PointerMode; tap?: boolean }
  | { type: 'pointer'; off: true };

export type RemoteMessage =
  | StageCommand
  | { type: 'qrExpand'; on: boolean }
  | { type: 'share'; on: boolean }
  | { type: 'poll'; open: boolean }
  | PointerMessage
  | QuizRemoteMessage
  | { type: 'end' }
  | { type: 'sync' }
  | { type: 'ping' };

export type ScreenMessage =
  | StageCommand
  | { type: 'ready'; cachedSlides: number; offlineSlide?: number }
  | { type: 'sync' }
  | { type: 'ping' };

export interface MessageByRole {
  audience: AudienceMessage;
  screen: ScreenMessage;
  remote: RemoteMessage;
}

/** Every command that can change `RoomState`. */
export type RoomCommand =
  | StageCommand
  | { type: 'qrExpand'; on: boolean }
  | { type: 'share'; on: boolean }
  | { type: 'poll'; open: boolean }
  | { type: 'vote'; choice: VoteChoice; previous: VoteChoice | null }
  | { type: 'end' };

export type Effect =
  /** Send the new views. Immediate changes skip the 250 ms batch. */
  | { type: 'flush'; immediate: boolean }
  | { type: 'pollOpened'; pollId: number; slide: number }
  | { type: 'pollClosed'; pollId: number }
  | { type: 'slideChanged'; from: number; to: number }
  | { type: 'ended' };

// ---------------------------------------------------------------- server -> client

export type ServerMessage<V extends PublicState = PublicState> =
  /**
   * `now` is the server clock, used to correct the device clock. `images: 'ws'` tells the audience
   * that slide images also arrive on this socket, as binary frames.
   */
  | { type: 'snapshot'; seq: number; now: number; state: V; images?: 'ws' }
  | { type: 'delta'; seq: number; patch: Patch<V>; burst?: ReactionCounts }
  | { type: 'burst'; counts: ReactionCounts }
  | { type: 'ended'; linksUntil: number }
  /** The caller's own vote, sent after `hello` and after each accepted or refused vote. */
  | { type: 'myVote'; pollId: number; choice: VoteChoice | null }
  | PointerMessage
  | ({ type: 'metrics' } & Metrics)
  | QuizServerMessage
  | { type: 'pong' };

export const CLOSE = {
  ended: 4000,
  unauthorized: 4001,
  full: 4003,
  notFound: 4004,
  excess: 4008,
  replaced: 4010,
} as const;
export type CloseCode = (typeof CLOSE)[keyof typeof CLOSE];
