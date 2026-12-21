/** Smallest share of the scoreboard a side gets, so that its number still fits. */
export const MIN_SHARE = 0.2;

/** Widths of the two sides as fractions that add up to 1. No votes means an even split. */
export function pollShares(up: number, down: number, min = MIN_SHARE): [number, number] {
  const total = up + down;
  const share = total > 0 ? Math.min(Math.max(up / total, min), 1 - min) : 0.5;
  return [share, 1 - share];
}
