/**
 * A slide chosen on this device that the room has not confirmed yet. `low` and `high` bound the
 * slides the room may still report on its way there, so that rapid presses do not flicker.
 */
export interface Hold {
  target: number;
  low: number;
  high: number;
}

export function holdAt(hold: Hold | null, roomSlide: number, target: number): Hold {
  return {
    target,
    low: Math.min(hold?.low ?? roomSlide, target),
    high: Math.max(hold?.high ?? roomSlide, target),
  };
}

/** Lets go once the room agrees, or once it shows that someone else moved it elsewhere. */
export function settleHold(hold: Hold | null, roomSlide: number): Hold | null {
  if (!hold) return null;
  const elsewhere = roomSlide < hold.low || roomSlide > hold.high;
  return roomSlide === hold.target || elsewhere ? null : hold;
}

export function clampSlide(slide: number, total: number): number {
  return Math.min(Math.max(slide, 1), Math.max(total, 1));
}
