/** Lets a tap through only so often. A refused tap does not push the next one further away. */
export function reactionGate(gapMs: number): (at: number) => boolean {
  let last = Number.NEGATIVE_INFINITY;
  return (at) => {
    if (at - last < gapMs) return false;
    last = at;
    return true;
  };
}
