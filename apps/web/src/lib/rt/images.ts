/**
 * Slide images the room pushes over the audience socket, kept as `blob:` addresses. A frame is the
 * 16 bytes of the image hash followed by the WebP bytes.
 */
import type { PushedImages } from './types.ts';

const HASH_BYTES = 16;
export const KEPT_IMAGES = 20;
/** How long the image of a new slide is expected before it is asked for over HTTP. */
export const IMAGE_WAIT_MS = 1500;

export class ImageInbox {
  /** A new object on every change, so that the screens notice. */
  view: PushedImages | null = null;

  /** Oldest first. */
  private readonly urls = new Map<string, string>();
  private current: string | null = null;
  private awaited: string | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly onChange: () => void;

  constructor(onChange: () => void) {
    this.onChange = onChange;
  }

  /** The room is on the slide with this image: expect it, unless it is already here. */
  expect(hash: string | null): void {
    if (hash === this.current) return;
    this.current = hash;
    this.stopWaiting();
    if (!hash || this.urls.has(hash)) return;
    this.awaited = hash;
    this.timer = setTimeout(() => {
      this.stopWaiting();
      this.onChange();
    }, IMAGE_WAIT_MS);
    this.publish();
  }

  add(frame: ArrayBuffer): void {
    if (frame.byteLength <= HASH_BYTES) return;
    const hash = Array.from(new Uint8Array(frame, 0, HASH_BYTES), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
    let url = this.urls.get(hash);
    // Sent again: keep the address, so the picture on the screen is not reloaded.
    this.urls.delete(hash);
    url ??= URL.createObjectURL(new Blob([frame.slice(HASH_BYTES)], { type: 'image/webp' }));
    this.urls.set(hash, url);
    for (const [old, address] of this.urls) {
      if (this.urls.size <= KEPT_IMAGES) break;
      this.urls.delete(old);
      URL.revokeObjectURL(address);
    }
    if (hash === this.awaited) this.stopWaiting();
    this.publish();
  }

  stopWaiting(): void {
    clearTimeout(this.timer);
    if (this.awaited === null) return;
    this.awaited = null;
    this.publish();
  }

  private publish(): void {
    this.view = { urls: this.urls, awaited: this.awaited };
  }
}
