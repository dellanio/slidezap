import type {
  DeviceStatus,
  ErrorCode,
  FlagReason,
  PairKind,
  PublicState,
  ReactionKind,
  RoomDeck,
  RoomReport,
  RoomSummary,
  VoteChoice,
} from '@slidezap/protocol';

/**
 * What the Worker may ask of a room. The object is addressed by room code, and codes are reused
 * after a room expires, so every owner call carries the room id and a mismatch means "not here".
 */

export interface RoomCreateInput {
  roomId: string;
  ownerUid: string;
  code: string;
  publicUrl: string;
  deck: RoomDeck;
}

export type Result<T> = { ok: true; value: T } | { ok: false; code: ErrorCode };

export interface RoomLiveStatus {
  status: 'live' | 'ended';
  screen: DeviceStatus;
  remote: DeviceStatus;
}

export interface AudienceSnapshot {
  seq: number;
  now: number;
  state: PublicState;
}

export interface RoomOutcome {
  summary: RoomSummary;
  full?: RoomReport;
  endedAt: number;
  linksUntil: number;
}

export interface RoomRpc {
  /** `conflict` when the code is taken. The Worker then draws another one. */
  create(input: RoomCreateInput): Promise<Result<null>>;

  // Owner calls. The Worker has already checked who owns `roomId`.
  liveStatus(roomId: string): Promise<Result<RoomLiveStatus>>;
  startPairing(
    roomId: string,
    kind: PairKind,
  ): Promise<Result<{ secret: string; expiresAt: number }>>;
  revoke(roomId: string, kind: PairKind): Promise<Result<null>>;
  /**
   * Freezes the room and returns the summary. Repeating returns the same summary. With
   * `ownerUid`, the room also checks the owner, for when the database cannot.
   */
  end(roomId: string, ownerUid?: string): Promise<Result<RoomSummary>>;
  /** Forgets the numbers of a rehearsal; `conflict` once the talk has ended. */
  resetMetrics(roomId: string): Promise<Result<null>>;
  /** How the talk ended; a null value while it is still live. */
  outcome(roomId: string): Promise<Result<RoomOutcome | null>>;
  /** Erases everything and closes every connection. */
  destroy(roomId: string): Promise<Result<null>>;

  // Public calls. `not_found` = never existed, `gone` = erased or expired.
  /** For the card of the link. Null for anything but a talk on air, without saying which. */
  cardTitle(): Promise<string | null>;
  /** An abuse report. A null value means it is accepted and not recorded. */
  flag(
    reason: FlagReason,
  ): Promise<Result<{ roomId: string; ownerUid: string; code: string } | null>>;
  pair(kind: PairKind, secret: string): Promise<Result<{ token: string }>>;
  /** `null` value = nothing newer than `since`. */
  audienceState(pid: string | null, since: number | null): Promise<Result<AudienceSnapshot | null>>;
  audienceVote(pid: string, choice: VoteChoice): Promise<Result<null>>;
  audienceReact(pid: string, kind: ReactionKind, count: number): Promise<Result<null>>;
  audienceClick(pid: string, linkId: string): Promise<Result<null>>;
}
