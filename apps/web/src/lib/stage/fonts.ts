/*
 * The big screen and the remote load their fonts before joining a room: the condensed face is
 * much narrower than any fallback. A blocked or slow font never holds them for long.
 */
const WAIT_MS = 2500;
const FACES = [
  '900 40px "Sofia Sans Extra Condensed"',
  '700 18px "Sofia Sans"',
  '400 18px "Sofia Sans"',
];

export function loadFonts(): Promise<void> {
  const all = Promise.allSettled(FACES.map((face) => document.fonts.load(face))).then(() => {});
  const limit = new Promise<void>((resolve) => setTimeout(resolve, WAIT_MS));
  return Promise.race([all, limit]);
}
