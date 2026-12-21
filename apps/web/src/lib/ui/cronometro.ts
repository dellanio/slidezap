/** `mm:ss`; minutes keep counting past the hour. */
export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
}

export interface Pace {
  status: 'ahead' | 'behind' | 'onTime';
  minutes: number;
}

/**
 * The planned time is split evenly between the slides. While the elapsed time is inside the
 * window of the current slide the talk is on time; outside it, the distance to the window is how
 * far ahead or behind it is. Less than a whole minute counts as on time.
 */
export function pace(
  elapsedMs: number,
  plannedMinutes: number | null,
  slide: number,
  totalSlides: number,
): Pace | null {
  if (!plannedMinutes || totalSlides < 1) return null;
  const perSlide = (plannedMinutes * 60_000) / totalSlides;
  const early = perSlide * (slide - 1) - elapsedMs;
  const late = elapsedMs - perSlide * slide;
  const ahead = Math.floor(early / 60_000);
  const behind = Math.floor(late / 60_000);
  if (ahead >= 1) return { status: 'ahead', minutes: ahead };
  if (behind >= 1) return { status: 'behind', minutes: behind };
  return { status: 'onTime', minutes: 0 };
}
