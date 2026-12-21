/**
 * Keep-alive frames, matched byte for byte. The room answers `PING` with `PONG` without waking
 * up, so the audience and the screen send exactly that. The remote sends `WAKE_PING`, the same
 * message with one space: it must reach the room, which then checks that the screen is alive.
 */
export const PING = '{"type":"ping"}';
export const PONG = '{"type":"pong"}';
export const WAKE_PING = '{"type": "ping"}';

export const PING_EVERY_MS = { audience: 25_000, screen: 10_000, remote: 10_000 } as const;

/** A connected screen that stays silent for longer than this is reported offline to the remote. */
export const SCREEN_SILENCE_MS = 15_000;
