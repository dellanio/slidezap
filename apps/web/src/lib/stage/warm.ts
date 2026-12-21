/*
 * Holds the images around the slide on the wall, already decoded, so that the next key shows its
 * slide in the same frame.
 */
export function around<T extends { n: number }>(images: readonly T[], slide: number): T[] {
  return images.filter((image) => image.n >= slide - 1 && image.n <= slide + 2);
}

export interface Warmable {
  src: string;
  decode(): Promise<void>;
}

export function warmer(create: () => Warmable = () => new Image()) {
  const held = new Map<string, Warmable>();
  return (urls: readonly string[]): void => {
    for (const url of held.keys()) if (!urls.includes(url)) held.delete(url);
    for (const url of urls) {
      if (held.has(url)) continue;
      const image = create();
      image.src = url;
      held.set(url, image);
      // Without a network and not stored: ask again the next time.
      image.decode().catch(() => held.delete(url));
    }
  };
}
