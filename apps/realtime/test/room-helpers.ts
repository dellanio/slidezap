import { env } from 'cloudflare:workers';
import {
  WAKE_PING,
  type PairKind,
  type PublicState,
  type RoomDeck,
  type ServerMessage,
} from '@slidezap/protocol';
import { expect, vi } from 'vitest';
import { openRoom, roomStub } from '../src/room/open.js';
import type { Result } from '../src/room/rpc.js';
import { call } from './helpers.js';

export function fakeHash(n: number, size: 1280 | 1920): string {
  return `${size === 1280 ? 'a' : 'b'}${String(n).padStart(3, '0')}`.padEnd(32, 'f');
}

export function makeDeck(slides = 6): RoomDeck {
  return {
    deckId: 'deck-1',
    title: 'Demo talk',
    author: 'Ada',
    plannedMinutes: 30,
    theme: 'ultravioleta',
    reactions: ['clap', 'heart'],
    slides: Array.from({ length: slides }, (_, i) => ({
      n: i + 1,
      title: `Title of slide ${i + 1}`,
      w: 1920,
      h: 1080,
      h1280: fakeHash(i + 1, 1280),
      h1920: fakeHash(i + 1, 1920),
    })),
    links: Array.from({ length: slides }, (_, i) => ({
      id: `l${i + 1}`,
      slide: i + 1,
      label: `Link ${i + 1}`,
      url: `https://example.com/${i + 1}`,
    })),
    notes: { '1': 'SECRET-NOTE opening', '3': 'SECRET-NOTE middle' },
  };
}

export function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`room call failed: ${result.code}`);
  return result.value;
}

export const pid = (n: number) => n.toString(16).padStart(32, '0');

let addresses = 0;
/** A fresh client address, so one test's misses do not count against another's. */
export const freshIp = () => `203.0.113.${(addresses += 1)}`;

export interface TestRoom {
  roomId: string;
  code: string;
  stub: ReturnType<typeof roomStub>;
}

export async function openTestRoom(
  deck: RoomDeck = makeDeck(),
  ownerUid = 'uid-1',
): Promise<TestRoom> {
  const roomId = crypto.randomUUID();
  const { code } = value(await openRoom(env, { roomId, ownerUid, deck }));
  return { roomId, code, stub: roomStub(env, code) };
}

export type Message = ServerMessage<PublicState> & Record<string, unknown>;
type Of<T extends Message['type']> = Extract<ServerMessage<PublicState>, { type: T }>;

export class TestSocket {
  readonly messages: Message[] = [];
  /** When each message arrived, in step with `messages`. */
  readonly times: number[] = [];
  /** Binary frames, apart from the messages. */
  readonly frames: ArrayBuffer[] = [];
  /** Every arrival in order: the type of a message, or `binary`. */
  readonly arrivals: string[] = [];
  closeCode: number | null = null;

  constructor(readonly ws: WebSocket) {
    ws.binaryType = 'arraybuffer';
    ws.addEventListener('message', (event) => {
      if (typeof event.data !== 'string') {
        this.arrivals.push('binary');
        this.frames.push(event.data as ArrayBuffer);
        return;
      }
      this.times.push(Date.now());
      const message = JSON.parse(event.data) as Message;
      this.arrivals.push(message.type);
      this.messages.push(message);
    });
    ws.addEventListener('close', (event) => {
      this.closeCode = event.code;
    });
    ws.accept();
  }

  send(message: object): void {
    this.ws.send(JSON.stringify(message));
  }

  of<T extends Message['type']>(type: T): Of<T>[] {
    return this.messages.filter((m) => m.type === type) as unknown as Of<T>[];
  }

  async next<T extends Message['type']>(type: T, count = 1): Promise<Of<T>> {
    await vi.waitFor(() => expect(this.of(type).length).toBeGreaterThanOrEqual(count), {
      timeout: 4000,
      interval: 10,
    });
    return this.of(type)[count - 1] as Of<T>;
  }

  async closed(): Promise<number> {
    await vi.waitFor(() => expect(this.closeCode).not.toBeNull(), { timeout: 4000, interval: 10 });
    return this.closeCode as number;
  }

  /** A round trip through the room: everything it sent before this has arrived. */
  async settle(): Promise<void> {
    const pongs = this.of('pong').length;
    this.ws.send(WAKE_PING);
    await this.next('pong', pongs + 1);
  }
}

export interface ConnectOptions {
  cookie?: string;
  origin?: string;
  ip?: string;
}

export function upgrade(path: string, { cookie, origin, ip }: ConnectOptions = {}) {
  const headers = new Headers({ Upgrade: 'websocket', Origin: origin ?? env.APP_ORIGIN });
  if (cookie) headers.set('Cookie', cookie);
  if (ip) headers.set('CF-Connecting-IP', ip);
  return call(path, { headers });
}

export async function connect(
  code: string,
  role: 'audience' | 'screen' | 'remote',
  options?: ConnectOptions,
): Promise<TestSocket> {
  const response = await upgrade(`/ws/${code}/${role}`, options);
  if (!response.webSocket) throw new Error(`no socket: ${response.status}`);
  return new TestSocket(response.webSocket);
}

/** An audience socket that has already said `hello`. */
export async function join(code: string, device: number): Promise<TestSocket> {
  const socket = await connect(code, 'audience');
  socket.send({ type: 'hello', participantId: pid(device) });
  await socket.settle();
  return socket;
}

export function postJson(path: string, body: unknown, ip?: string) {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (ip) headers.set('CF-Connecting-IP', ip);
  return call(path, { method: 'POST', headers, body: JSON.stringify(body) });
}

/** Generates a PIN or QR secret and trades it, returning the `name=value` of the cookie. */
export async function pairCookie(room: TestRoom, kind: PairKind): Promise<string> {
  const { secret } = value(await room.stub.startPairing(room.roomId, kind));
  const response = await postJson('/api/pair', { code: room.code, kind, secret });
  expect(response.status).toBe(204);
  return (response.headers.get('set-cookie') ?? '').split(';')[0] as string;
}

export async function connectDevice(room: TestRoom, kind: PairKind): Promise<TestSocket> {
  const socket = await connect(room.code, kind, { cookie: await pairCookie(room, kind) });
  await socket.next('snapshot');
  return socket;
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** The limiters count by the minute of the clock: waits for the next one if this is about to end. */
export async function steadyMinute(): Promise<void> {
  const left = 60_000 - (Date.now() % 60_000);
  if (left < 10_000) await sleep(left + 50);
}
/** Longer than one turn of the 250 ms batch. */
export const nextBatch = () => sleep(400);
