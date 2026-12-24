import type { ReactionKind, RoomDeck, SlideImage, Theme, PublicState } from './types.js';
import type { ImageSize } from './limits.js';
import type { DeckPhone } from './phone.js';
import type { QuizDeck, QuizReport } from './quiz.js';

/** Request and response bodies of the HTTP API. Dates are epoch milliseconds. */

export type SignupMode = 'invite' | 'open';
/**
 * There is no account yet with `waitlist`, `refused` (the e-mail is of a throwaway service) and
 * `check` (the person has to pass the sign-up check to open one).
 */
export type AccountStatus = 'active' | 'waitlist' | 'refused' | 'check' | 'blocked' | 'deleting';
export type ImagesState = 'uploading' | 'ready' | 'purged';
export type DeviceStatus = 'offline' | 'waiting' | 'online';
export type PairKind = 'screen' | 'remote';

export interface ConfigResponse {
  signupMode: SignupMode;
  /** Public key of the Turnstile widget that sign-up asks for, or null when it asks for none. */
  signupCheck: string | null;
  roomsOpen: boolean;
  uploadsOpen: boolean;
}

export interface MeResponse {
  status: AccountStatus;
  emailVerified: boolean;
  limits: { decks: number; deckBytes: number; roomsPerDay: number; audience: number };
  usage: { decks: number; roomsToday: number; liveRoomId: string | null };
}

export interface DeckSettings {
  theme: Theme;
  reactions: ReactionKind[];
  /** The audience may download the slides it was shown, once the talk is over. */
  download: boolean;
}

export interface Deck {
  id: string;
  title: string;
  slideCount: number;
  bytes: number;
  imagesState: ImagesState;
  slides: SlideImage[];
  plannedMinutes: number | null;
  settings: DeckSettings;
  linkCount: number;
  createdAt: number;
  updatedAt: number;
  lastUsedAt: number | null;
  rev: number;
}

export interface DeckLink {
  id: string;
  slide: number;
  label: string;
  url: string;
  active: boolean;
}

export type Notes = Record<string, string>;

export interface DeckCreateRequest {
  title: string;
  slideCount: number;
  plannedMinutes?: number | null;
  /** No, unless the presenter was asked and said yes. */
  download?: boolean;
}
export interface DeckResponse {
  deck: Deck;
}
export interface DeckListResponse {
  decks: Deck[];
}
export interface DeckDetailResponse {
  deck: Deck;
  links: DeckLink[];
  notes: Notes;
}
export interface DeckPatchRequest {
  rev: number;
  title?: string;
  plannedMinutes?: number | null;
  /** Without `download`, the permission stays as it is. */
  settings?: Omit<DeckSettings, 'download'> & { download?: boolean };
  links?: DeckLink[];
  notes?: Notes;
}
/** The quiz of a presentation. `rev` is the revision of the presentation, as in a `PATCH`. */
export interface DeckQuizResponse {
  quiz: QuizDeck;
  rev: number;
}
/** Replaces the whole quiz. */
export interface DeckQuizRequest extends QuizDeck {
  rev: number;
}
/** Null when nothing was ever read from the slides. `rev` is the one of the presentation. */
export interface DeckPhoneResponse {
  phone: DeckPhone | null;
  rev: number;
}
/** Replaces the whole phone layout. */
export interface DeckPhoneRequest extends DeckPhone {
  rev: number;
}
export interface DeckImagesResponse {
  present: [n: number, size: ImageSize][];
}
export interface ImageUploadResponse {
  hash: string;
  bytes: number;
}
/** The server fills in `h1280` and `h1920` from what it stored. */
export interface DeckFinishRequest {
  slides: { n: number; title: string; w: number; h: number }[];
}

export interface RoomCreateRequest {
  deckId: string;
}
export interface RoomCreateResponse {
  id: string;
  code: string;
  audienceUrl: string;
}
export interface RoomSummary {
  uniqueDevices: number;
  peak: number;
  openedLinkPct: number;
  reactionsTotal: number;
  reactionsByKind: Partial<Record<ReactionKind, number>>;
  polls: { slide: number; up: number; down: number }[];
  topLinks: { label: string; clicks: number }[];
  durationMin: number;
}
export interface RoomListItem {
  id: string;
  code: string;
  deckId: string;
  deckTitle: string;
  status: 'live' | 'ended';
  createdAt: number;
  endedAt: number | null;
  linksUntil: number | null;
  summary: RoomSummary | null;
}
export interface RoomListResponse {
  rooms: RoomListItem[];
}
export interface RoomStatusResponse {
  id: string;
  status: 'live' | 'ended';
  code: string;
  deckId: string;
  deckTitle: string;
  audienceUrl: string;
  screen: DeviceStatus;
  remote: DeviceStatus;
}
export interface PairStartRequest {
  kind: PairKind;
}
export type PairStartResponse =
  { pin: string; expiresAt: number } | { url: string; expiresAt: number };
export interface PairRequest {
  code: string;
  kind: PairKind;
  secret: string;
}
export interface EndRoomResponse {
  summary: RoomSummary;
}
/** One slide of the deck over the whole talk; repeated visits add up. */
export interface ReportSlide {
  n: number;
  /** When it was first on screen, or null when it never was. */
  enteredAt: number | null;
  seconds: number;
  reactions: number;
  /** Devices that opened each link of this slide, added up. */
  clicks: number;
}
export interface ReportPoint {
  /** Seconds from the first window of the talk. */
  t: number;
  /** Sent during the window. */
  reactions: number;
  /** Most devices connected at the same time during the window. */
  connected: number;
}
export interface ReportLink {
  id: string;
  slide: number;
  label: string;
  clicks: number;
}
/** The detailed numbers of a finished talk. Counts only: nothing about any one person. */
export interface RoomReport {
  startedAt: number;
  /** Width of each point of the timeline. */
  stepSeconds: number;
  slides: ReportSlide[];
  timeline: ReportPoint[];
  links: ReportLink[];
  /** Absent when no quiz was played. Its podium carries the nicknames people chose. */
  quiz?: QuizReport;
}
export interface ReportResponse {
  room: RoomListItem;
  summary: RoomSummary | null;
  /** Absent for talks recorded without a detailed report. */
  full?: RoomReport;
}
export interface AudienceStateResponse {
  seq: number;
  now: number;
  state: PublicState;
}
export type FlagReason = 'phishing' | 'offensive' | 'copyright' | 'other';
export interface FlagRequest {
  reason: FlagReason;
  details?: string;
}
/** Opens the account of who is signed in. */
export interface JoinRequest {
  /** What the widget gave. Good for one request, for five minutes. */
  token: string;
}
/** Names the sign-up form in the token, so that one made for another form is refused. */
export const SIGNUP_ACTION = 'signup';

export interface DeleteAccountRequest {
  confirm: 'EXCLUIR';
}
export interface DeleteAccountResponse {
  /** False when there is more to delete than one request can take: call again. */
  done: boolean;
}
/** Operator only: takes a talk off the air. */
export interface AdminTakedownRequest {
  roomId: string;
}

export type { RoomDeck };
