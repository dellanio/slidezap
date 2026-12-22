/*
 * The laser and the spotlight of the wall, drawn on a canvas that lies over the slide picture.
 * Frames are asked for only while there is something to draw.
 */
import type { PointerMessage } from '@slidezap/protocol';
import { containRect, fromImagePoint, type Point, type Rect } from '../pointer/geometry.ts';
import { createPointerTrack, type PointerFrame } from '../pointer/receive.ts';

/* Sizes as shares of the width of the picture, so that they grow with the projector. */
const DOT = 0.009;
const SPOT = 0.11;
const RING_FROM = 0.018;
const RING_TO = 0.055;
const SHADE = 0.78;

export interface PointerColours {
  dot: string;
  light: string;
  dark: string;
}

/** Where the canvas is and what the browser provides; the tests stand in for all of it. */
export interface PointerEnv {
  now(): number;
  frame(run: () => void): number;
  cancel(handle: number): void;
  reducedMotion(): boolean;
}

export interface Surface {
  context: CanvasRenderingContext2D;
  /** The size of the canvas, in its own pixels. */
  width: number;
  height: number;
  /** Width over height of the picture underneath. */
  ratio: number;
  colours: PointerColours;
}

/** A sharper canvas would cost frames on a modest computer and show nothing more. */
const MAX_DENSITY = 2;

const browser: PointerEnv = {
  now: () => performance.now(),
  frame: (run) => requestAnimationFrame(run),
  cancel: (handle) => cancelAnimationFrame(handle),
  reducedMotion: () => matchMedia('(prefers-reduced-motion: reduce)').matches,
};

function circle(ctx: CanvasRenderingContext2D, at: Point, radius: number): void {
  ctx.beginPath();
  ctx.arc(at.x, at.y, radius, 0, Math.PI * 2);
}

/** A light ring inside a dark one shows on any slide. */
function halo(
  ctx: CanvasRenderingContext2D,
  at: Point,
  radius: number,
  line: number,
  colours: PointerColours,
): void {
  ctx.lineWidth = line;
  ctx.strokeStyle = colours.light;
  circle(ctx, at, radius + line / 2);
  ctx.stroke();
  ctx.strokeStyle = colours.dark;
  circle(ctx, at, radius + line * 1.5);
  ctx.stroke();
}

function paint(surface: Surface, image: Rect, { dot, ring }: PointerFrame, still: boolean): void {
  const { context: ctx, colours } = surface;
  ctx.clearRect(0, 0, surface.width, surface.height);
  const unit = image.width;

  if (dot?.mode === 'spotlight') {
    ctx.globalAlpha = SHADE;
    ctx.fillStyle = colours.dark;
    ctx.fillRect(image.left, image.top, image.width, image.height);
    // The circle is cut out of the shade: the slide shows through, untouched.
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'destination-out';
    circle(ctx, fromImagePoint(dot, image), unit * SPOT);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  } else if (dot) {
    const at = fromImagePoint(dot, image);
    ctx.fillStyle = colours.dot;
    circle(ctx, at, unit * DOT);
    ctx.fill();
    halo(ctx, at, unit * DOT, unit * DOT * 0.35, colours);
  }

  if (ring) {
    // With reduced motion the ring holds still and then leaves.
    const progress = still ? 0.5 : ring.progress;
    ctx.globalAlpha = still ? 1 : 1 - progress;
    const radius = unit * (RING_FROM + (RING_TO - RING_FROM) * progress);
    halo(ctx, fromImagePoint(ring, image), radius, unit * 0.004, colours);
    ctx.globalAlpha = 1;
  }
}

export function createStagePointer(env: PointerEnv = browser) {
  const track = createPointerTrack();
  let surface: Surface | null = null;
  /** The last place heard, where reduced motion draws without gliding to it. */
  let heard: Point | null = null;
  let handle: number | null = null;

  function draw(): void {
    handle = null;
    if (!surface) return;
    const now = env.now();
    const still = env.reducedMotion();
    const { dot, ring } = track.frame(now);
    const image = containRect(surface, surface.ratio);
    paint(surface, image, { dot: dot && still && heard ? { ...dot, ...heard } : dot, ring }, still);
    if (track.active(now)) schedule();
  }

  function schedule(): void {
    if (surface && handle === null) handle = env.frame(draw);
  }

  function stop(): void {
    if (handle !== null) env.cancel(handle);
    handle = null;
  }

  /** The canvas to draw on; call again after a change of its size. Returns the way out. */
  function attach(next: Surface): () => void {
    surface = next;
    // A canvas that was resized is blank: draw at once what is still being pointed at.
    if (track.active(env.now())) schedule();
    return () => {
      if (surface !== next) return;
      stop();
      surface = null;
    };
  }

  return {
    attach,
    /**
     * A canvas of the page over a picture of proportion `ratio` (width / height): it is kept at
     * the size it is shown at. Returns the way out.
     */
    mount(canvas: HTMLCanvasElement, ratio: number): () => void {
      const context = canvas.getContext('2d');
      if (!context) return () => {};
      const tokens = getComputedStyle(canvas);
      const token = (name: string) => tokens.getPropertyValue(name).trim();
      const colours = { dot: token('--azul'), light: token('--papel'), dark: token('--tinta') };
      let detach = () => {};
      const resize = new ResizeObserver(() => {
        const density = Math.min(window.devicePixelRatio || 1, MAX_DENSITY);
        canvas.width = Math.round(canvas.clientWidth * density);
        canvas.height = Math.round(canvas.clientHeight * density);
        const { width, height } = canvas;
        detach = attach({ context, width, height, ratio, colours });
      });
      resize.observe(canvas);
      return () => {
        resize.disconnect();
        detach();
      };
    },
    receive(message: PointerMessage): void {
      if (!('off' in message)) heard = { x: message.x, y: message.y };
      track.receive(message, env.now());
      // One frame even after `off`, to wipe what was there.
      schedule();
    },
    /** As when the slide changes or something else takes the wall. */
    clear(): void {
      track.clear();
      heard = null;
      stop();
      surface?.context.clearRect(0, 0, surface.width, surface.height);
    },
  };
}

export type StagePointer = ReturnType<typeof createStagePointer>;
