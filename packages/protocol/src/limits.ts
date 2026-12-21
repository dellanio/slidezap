const DAY = 24 * 60 * 60 * 1000;

export const LIMITS = {
  decksPerAccount: 3,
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
  pinTtlMs: 10 * 60 * 1000,
  pinErrors: 5,
  idleRoomMs: 7 * DAY,
  linksPageMs: 7 * DAY,
  pointersPerSecond: 20,
  /** Abuse reports recorded per room; past this they are accepted and dropped. */
  flagsPerRoom: 20,
  flagDetails: 500,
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
  stopAtPercent: 80,
} as const;

export const IMAGE_SIZES = [1280, 1920] as const;
export type ImageSize = (typeof IMAGE_SIZES)[number];
