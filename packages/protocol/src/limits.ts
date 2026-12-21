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
} as const;

export const IMAGE_SIZES = [1280, 1920] as const;
export type ImageSize = (typeof IMAGE_SIZES)[number];
