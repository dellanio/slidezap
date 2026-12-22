import type { ReactionKind, RoomDeck, SlideImage, Theme, PublicState } from './types.js';
import type { ImageSize } from './limits.js';

/** Request and response bodies of the HTTP API. Dates are epoch milliseconds. */

export type SignupMode = 'invite' | 'open';
export type AccountStatus = 'active' | 'waitlist' | 'blocked' | 'deleting';
export type ImagesState = 'uploading' | 'ready' | 'purged';
export type DeviceStatus = 'offline' | 'waiting' | 'online';
export type PairKind = 'screen' | 'remote';

export interface ConfigResponse {
  signupMode: SignupMode;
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
  settings?: DeckSettings;
  links?: DeckLink[];
  notes?: Notes;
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
export interface ReportResponse {
  room: RoomListItem;
  summary: RoomSummary | null;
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
