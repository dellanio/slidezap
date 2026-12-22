/** How far up the window a block has to come before its entrance plays. */
const MARGIN = '0px 0px -22% 0px';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Marks a block with `data-espera` until it comes into view, and with `data-visto` from then on.
 * A block that is already on the screen gets neither, and so does every block when there is no
 * script or the person asked for less motion: what waits is only the picture, never the words.
 */
export function entrada(shown?: () => void, waiting?: () => void) {
  return (node: HTMLElement) => {
    if (still() || node.getBoundingClientRect().top < innerHeight) return;
    node.dataset['espera'] = '';
    waiting?.();
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        delete node.dataset['espera'];
        node.dataset['visto'] = '';
        shown?.();
      },
      { rootMargin: MARGIN },
    );
    observer.observe(node);
    return () => observer.disconnect();
  };
}

/** Calls back once, when the block is less than a window away. */
export function aproxima(near: () => void) {
  return (node: HTMLElement) => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        near();
      },
      { rootMargin: '100% 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  };
}

/** The votes as they come in, up to the final count. */
export const COUNTING = [
  [4, 1],
  [19, 6],
  [38, 11],
  [57, 22],
  [74, 27],
  [86, 31],
] as const;

/** Walks the count from the start; returns how to stop it. */
export function countVotes(set: (index: number) => void, everyMs = 320): () => void {
  let index = 0;
  set(index);
  const timer = setInterval(() => {
    index += 1;
    set(index);
    if (index === COUNTING.length - 1) clearInterval(timer);
  }, everyMs);
  return () => clearInterval(timer);
}
