/** A double tap counts once. */
export const DOUBLE_TAP_MS = 150;

export function tapFilter(gap = DOUBLE_TAP_MS): (control: string, at: number) => boolean {
  const last = new Map<string, number>();
  return (control, at) => {
    const before = last.get(control);
    last.set(control, at);
    return before === undefined || at - before >= gap;
  };
}
