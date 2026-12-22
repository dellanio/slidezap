import type {
  MessageByRole,
  Metrics,
  PointerMessage,
  QuizServerMessage,
  ReactionCounts,
  Role,
  ViewByRole,
  VoteChoice,
} from '@slidezap/protocol';

/**
 * `connecting` → `live` ⇄ `reconnecting` → `http` (audience only), or one of the final phases.
 * `crowded` = the HTTP fallback is full: the device should try the mobile network instead.
 */
export type Phase =
  | 'connecting'
  | 'live'
  | 'reconnecting'
  | 'http'
  | 'crowded'
  | 'ended'
  | 'full'
  | 'notFound'
  | 'gone'
  | 'unauthorized'
  | 'replaced';

export interface RoomEvents {
  burst: ReactionCounts;
  pointer: PointerMessage;
  /** The server refused a vote or a reaction; the screen already went back to the old value. */
  refused: 'vote' | 'react';
  /** A message of the quiz. A room without one never sends any. */
  quiz: QuizServerMessage;
  /** A socket opened, the first one included: what it missed is about to be said again. */
  open: null;
}

/** Slide images that came over the socket. */
export interface PushedImages {
  /** `blob:` address by image hash. */
  readonly urls: ReadonlyMap<string, string>;
  /** An image worth a moment's wait before it is asked for over HTTP. */
  readonly awaited: string | null;
}

/** Live connection to a room. `phase`, `state`, `metrics`, `myVote` and `pushed` are reactive. */
export interface RoomClient<R extends Role> {
  readonly phase: Phase;
  readonly state: ViewByRole[R] | null;
  readonly metrics: Metrics | null;
  readonly myVote: { pollId: number; choice: VoteChoice | null } | null;
  /** Null or absent while the room has pushed no image and announced none. */
  readonly pushed?: PushedImages | null;
  /** Server clock in epoch milliseconds. */
  now(): number;
  /** False when there is no open connection; nothing is queued. */
  send(message: MessageByRole[R]): boolean;
  on<K extends keyof RoomEvents>(event: K, listener: (value: RoomEvents[K]) => void): () => void;
  start(): void;
  stop(): void;
}
