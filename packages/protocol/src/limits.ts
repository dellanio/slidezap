const DAY = 24 * 60 * 60 * 1000;

export const LIMITS = {
  decksPerAccount: 10,
  deckBytes: 25 * 1024 * 1024,
  imageBytes: 1_500_000,
  slidesPerDeck: 120,
  linksPerDeck: 200,
  linkLabel: 120,
  linkUrl: 2048,
  notesPerSlide: 4000,
  deckTitle: 120,
  slideTitle: 80,
  plannedMinutes: 480,
  reactionsPerDeck: 6,
  roomsPerDay: 10,
  liveRoomsPerAccount: 1,
  audiencePerRoom: 300,
  httpFallbackPerRoom: 50,
  httpFallbackWindowMs: 60_000,
  jsonBodyBytes: 256 * 1024,
  wsMessageBytes: 4096,
  invalidMessagesInARow: 10,
  reactionBurst: 5,
  reactionRefillMs: 300,
  flushMs: 250,
  pinTtlMs: 20 * 60 * 1000,
  pinErrors: 5,
  idleRoomMs: 7 * DAY,
  linksPageMs: 7 * DAY,
  pointersPerSecond: 20,
  flagDetails: 500,
  /** Width of one window of the talk's timeline. */
  reportWindowMs: 10_000,
  /** Points of a timeline, 8 hours of single windows; longer talks join windows. */
  reportPoints: 2880,
} as const;

/**
 * What keeps one room within the free plan. Past a ceiling people still follow the slides; what
 * is over it is not counted and writes nothing. Kept apart from `LIMITS` so that only the server
 * carries it.
 */
export const ROOM_CEILINGS = {
  /** Messages an audience socket may send: a burst, then one more every refill. */
  audienceMessageBurst: 30,
  audienceMessageRefillMs: 333,
  /** Messages over that allowance after which the socket is closed. */
  droppedMessagesBeforeClose: 60,
  /** An audience socket that has not said `hello` by then gives up its place in a full room. */
  helloTimeoutMs: 10_000,
  /** Votes one device may write: a burst to change its mind, then one more every refill. */
  voteBurst: 3,
  voteRefillMs: 1000,
  /** Changes of mind recorded in one poll, all devices together. A first vote is not one. */
  voteChangesPerPoll: 3000,
  participantsPerRoom: 3000,
  newParticipantsPerMinute: 600,
  /** Abuse reports recorded per room; past these they are accepted and dropped. */
  flagsPerReasonPerDay: 10,
  flagsPerRoom: 200,
} as const;

/**
 * Ceilings of the free plan the service runs on: requests and rows are per UTC day, storage is
 * the total. At `stopAtPercent` of any of them nothing new is started.
 */
export const FREE_TIER = {
  workerRequestsPerDay: 100_000,
  doRequestsPerDay: 100_000,
  rowsWrittenPerDay: 100_000,
  storageBytes: 5 * 1000 ** 3,
  /** In place of `storageBytes` when the slide images are in a bucket (Cloudflare R2). */
  bucketBytes: 10 * 1000 ** 3,
  stopAtPercent: 80,
} as const;

export const IMAGE_SIZES = [1280, 1920] as const;
export type ImageSize = (typeof IMAGE_SIZES)[number];
