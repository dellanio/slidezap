/** The clock of a picture that walks through scenes by itself, until somebody chooses one. */
export class Scenes {
  index = $state(0);
  playing = $state(true);
  visible = $state(true);
  /** Off until the page is alive, and for good for whoever asked for less motion. */
  animated = $state(false);
  running = $derived(this.playing && this.visible);

  readonly #total: number;
  readonly #share: number;

  /** `share` is how much of the picture has to be in the window for the clock to run. */
  constructor(total: number, share = 0) {
    this.#total = total;
    this.#share = share;
  }

  next = () => {
    this.index = (this.index + 1) % this.#total;
  };

  choose(index: number) {
    this.index = index;
    this.playing = false;
  }

  /** Attach it to the picture. */
  watch = (node: HTMLElement) => {
    this.animated = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) this.visible = entry.isIntersecting && entry.intersectionRatio >= this.#share;
      },
      { threshold: this.#share },
    );
    observer.observe(node);
    return () => observer.disconnect();
  };
}
