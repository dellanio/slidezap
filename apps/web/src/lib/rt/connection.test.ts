import { CLOSE, PING, WAKE_PING, type PublicState, type Role } from '@slidezap/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RoomConnection,
  type ConnectionDeps,
  type HttpReply,
  type SocketHandlers,
} from './connection.ts';
import { IMAGE_WAIT_MS, KEPT_IMAGES } from './images.ts';

const PID = 'ab'.repeat(16);

class FakeSocket {
  readonly sent: string[] = [];
  closed = false;
  readonly path: string;
  private readonly handlers: SocketHandlers;

  constructor(path: string, handlers: SocketHandlers) {
    this.path = path;
    this.handlers = handlers;
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.closed = true;
  }

  open(): void {
    this.handlers.open();
  }

  receive(message: object): void {
    this.handlers.message(JSON.stringify(message));
  }

  binary(data: ArrayBuffer): void {
    this.handlers.message(data);
  }

  drop(code = 1006): void {
    this.handlers.close(code);
  }

  messages(): Record<string, unknown>[] {
    return this.sent.map((data) => JSON.parse(data) as Record<string, unknown>);
  }
}

interface Call {
  path: string;
  body: unknown;
}

function publicState(patch: Partial<PublicState> = {}): PublicState {
  return {
    status: 'live',
    code: 'K7QM',
    deckId: 'deck1',
    title: 'Cidades que esfriam',
    author: null,
    theme: 'ultravioleta',
    reactions: ['clap', 'heart', 'idea'],
    slide: 1,
    maxSlideReached: 1,
    shareOn: true,
    blackout: false,
    slides: [{ n: 1, title: 'Capa', w: 1280, h: 720, h1280: 'a', h1920: 'b' }],
    links: [],
    poll: null,
    linksUntil: null,
    ...patch,
  };
}

const openPoll = { id: 1, slide: 1, open: true, up: 0, down: 0 };

const snapshot = (seq: number, patch: Partial<PublicState> = {}) => ({
  type: 'snapshot',
  seq,
  now: Date.now() + 5000,
  state: publicState(patch),
});

const reply = (status: number, body: unknown = null): HttpReply => ({
  status,
  json: () => Promise.resolve(body),
});

const stateReply = (seq: number, patch: Partial<PublicState> = {}) =>
  reply(200, { seq, now: Date.now(), state: publicState(patch) });

function setup<R extends Role = 'audience'>(role: R = 'audience' as R) {
  const sockets: FakeSocket[] = [];
  const calls: Call[] = [];
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  /** What the fake server answers over HTTP; tests replace it. */
  const server: { answer: (call: Call) => Promise<HttpReply> } = {
    answer: () => Promise.reject(new Error('offline')),
  };
  const deps: ConnectionDeps = {
    socket: (path, handlers) => {
      const socket = new FakeSocket(path, handlers);
      sockets.push(socket);
      return socket;
    },
    http: (path, body) => {
      const call = { path, body };
      calls.push(call);
      return server.answer(call);
    },
    now: () => Date.now(),
    random: () => 0,
    participantId: () => PID,
    window,
    document,
  };
  const connection = new RoomConnection(role, 'K7QM', deps);
  const refused: string[] = [];
  connection.on('refused', (what) => refused.push(what));

  const socket = (): FakeSocket => {
    const last = sockets.at(-1);
    if (!last) throw new Error('No socket yet');
    return last;
  };
  /** Starts and brings the room up, as a healthy server would. */
  const live = (patch: Partial<PublicState> = {}) => {
    connection.start();
    socket().open();
    socket().receive(snapshot(1, patch));
  };
  return { connection, sockets, socket, calls, server, window, document, refused, live };
}

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('opening the room', () => {
  it('connects to the path of the role and introduces the audience device', () => {
    const { connection, socket, live } = setup();
    expect(connection.phase).toBe('connecting');
    live();
    expect(socket().path).toBe('/ws/K7QM/audience');
    expect(socket().messages()).toEqual([{ type: 'hello', participantId: PID }]);
    expect(connection.phase).toBe('live');
    expect(connection.state?.title).toBe('Cidades que esfriam');
    expect(connection.now()).toBe(Date.now() + 5000);
  });

  it('says nothing on open for the screen and the remote', () => {
    const { socket, live } = setup('screen');
    live();
    expect(socket().path).toBe('/ws/K7QM/screen');
    expect(socket().sent).toEqual([]);
  });

  it('asks for a new snapshot once when a delta was missed', () => {
    const { connection, socket, live } = setup();
    live();
    socket().receive({ type: 'delta', seq: 3, patch: { slide: 3 } });
    socket().receive({ type: 'delta', seq: 4, patch: { slide: 4 } });
    expect(
      socket()
        .messages()
        .filter((m) => m.type === 'sync'),
    ).toHaveLength(1);
    expect(connection.state?.slide).toBe(1);
    socket().receive(snapshot(4, { slide: 4 }));
    socket().receive({ type: 'delta', seq: 5, patch: { slide: 5 } });
    expect(connection.state?.slide).toBe(5);
  });

  it('passes bursts, pointers and metrics on', () => {
    const { connection, socket, live } = setup('remote');
    const bursts: unknown[] = [];
    const pointers: unknown[] = [];
    connection.on('burst', (counts) => bursts.push(counts));
    const off = connection.on('pointer', (pointer) => pointers.push(pointer));
    live();
    socket().receive({ type: 'burst', counts: { clap: 2 } });
    socket().receive({ type: 'delta', seq: 2, patch: {}, burst: { heart: 1 } });
    socket().receive({ type: 'pointer', off: true });
    off();
    socket().receive({ type: 'pointer', off: true });
    socket().receive({
      type: 'metrics',
      connected: 9,
      reactions10s: 1,
      screenOnline: true,
      screenPaired: true,
    });
    expect(bursts).toEqual([{ clap: 2 }, { heart: 1 }]);
    expect(pointers).toEqual([{ type: 'pointer', off: true }]);
    expect(connection.metrics).toEqual({
      connected: 9,
      reactions10s: 1,
      screenOnline: true,
      screenPaired: true,
    });
  });

  it('sends nothing and queues nothing without a connection', () => {
    const { connection, socket } = setup('remote');
    expect(connection.send({ type: 'nav', dir: 'next' })).toBe(false);
    connection.start();
    expect(connection.send({ type: 'nav', dir: 'next' })).toBe(false);
    socket().open();
    expect(socket().sent).toEqual([]);
    expect(connection.send({ type: 'nav', dir: 'next' })).toBe(true);
    expect(socket().messages()).toEqual([{ type: 'nav', dir: 'next' }]);
  });
});

describe('keep-alive', () => {
  it.each([
    ['audience', 25_000, PING],
    ['screen', 10_000, PING],
    ['remote', 10_000, WAKE_PING],
  ] as const)('%s pings every %i ms', async (role, every, frame) => {
    const { socket, live } = setup(role);
    live();
    await tick(every - 1);
    expect(socket().sent).not.toContain(frame);
    await tick(1);
    expect(socket().sent.at(-1)).toBe(frame);
  });

  it('takes ten silent seconds after a ping as a lost connection', async () => {
    const { connection, sockets, socket, live } = setup();
    live();
    await tick(25_000 + 9999);
    expect(connection.phase).toBe('live');
    await tick(1);
    expect(connection.phase).toBe('reconnecting');
    expect(socket().closed).toBe(true);
    await tick(500);
    expect(sockets).toHaveLength(2);
  });

  it('keeps the connection when the pong arrives', async () => {
    const { connection, sockets, socket, live } = setup('screen');
    live();
    for (let round = 0; round < 5; round++) {
      await tick(10_000);
      socket().receive({ type: 'pong' });
    }
    expect(connection.phase).toBe('live');
    expect(sockets).toHaveLength(1);
  });
});

describe('reconnection', () => {
  it('waits longer each time, up to ten seconds, and keeps the content', async () => {
    const { connection, sockets, socket, live } = setup('screen');
    live();
    for (const [index, wait] of [500, 1000, 2000, 4000, 8000, 10_000, 10_000].entries()) {
      socket().drop();
      expect(connection.phase).toBe('reconnecting');
      await tick(wait - 1);
      expect(sockets).toHaveLength(index + 1);
      await tick(1);
      expect(sockets).toHaveLength(index + 2);
    }
    expect(connection.state).not.toBeNull();
    socket().open();
    socket().receive(snapshot(9, { slide: 4 }));
    expect(connection.phase).toBe('live');
    socket().drop();
    await tick(500);
    expect(sockets).toHaveLength(9);
  });

  it('spreads the attempts over the second half of each step', async () => {
    const context = setup('screen');
    const random = vi.fn(() => 1);
    const sockets: FakeSocket[] = [];
    const connection = new RoomConnection('screen', 'K7QM', {
      socket: (path, handlers) => {
        const socket = new FakeSocket(path, handlers);
        sockets.push(socket);
        return socket;
      },
      http: () => Promise.reject(new Error('offline')),
      now: () => Date.now(),
      random,
      participantId: () => PID,
      window: context.window,
      document: context.document,
    });
    connection.start();
    sockets[0]?.drop();
    await tick(249);
    expect(sockets).toHaveLength(1);
    await tick(1);
    expect(sockets).toHaveLength(2);
    connection.stop();
  });

  it('gives up on an attempt that never opens', async () => {
    const { sockets, socket, connection } = setup('screen');
    connection.start();
    await tick(10_000);
    expect(socket().closed).toBe(true);
    await tick(500);
    expect(sockets).toHaveLength(2);
  });

  it('tries at once when the network comes back and marks offline', async () => {
    const { connection, sockets, socket, window, live } = setup();
    live();
    window.dispatchEvent(new Event('offline'));
    expect(connection.phase).toBe('reconnecting');
    window.dispatchEvent(new Event('online'));
    expect(sockets).toHaveLength(2);
    socket().open();
    socket().receive(snapshot(8, { slide: 1 }));
    expect(connection.phase).toBe('live');
    // A network change also retires a socket that still looks open.
    window.dispatchEvent(new Event('online'));
    expect(sockets[1]?.closed).toBe(true);
    expect(sockets).toHaveLength(3);
  });

  it('checks the connection when the tab comes back', async () => {
    const { connection, socket, document, live } = setup();
    live();
    document.visibilityState = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(socket().messages()).toHaveLength(1);
    document.visibilityState = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(socket().messages().at(-1)).toEqual({ type: 'sync' });
    await tick(3000);
    expect(connection.phase).toBe('reconnecting');
  });

  it('skips the wait when the tab comes back while reconnecting', () => {
    const { sockets, socket, document, live } = setup();
    live();
    socket().drop();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(sockets).toHaveLength(2);
  });

  it('retries after being closed for excess', async () => {
    const { connection, sockets, socket, live } = setup();
    live();
    socket().drop(CLOSE.excess);
    expect(connection.phase).toBe('reconnecting');
    await tick(500);
    expect(sockets).toHaveLength(2);
  });

  it('stops for good on stop', async () => {
    const { connection, sockets, socket, window, live } = setup();
    live();
    connection.stop();
    expect(socket().closed).toBe(true);
    window.dispatchEvent(new Event('online'));
    await tick(200_000);
    expect(sockets).toHaveLength(1);
  });
});

describe('close codes', () => {
  async function finished(code: number, context: ReturnType<typeof setup>) {
    context.socket().drop(code);
    await tick(200_000);
    context.window.dispatchEvent(new Event('online'));
    context.document.dispatchEvent(new Event('visibilitychange'));
    expect(context.sockets).toHaveLength(1);
  }

  it('reads the final state over HTTP when the talk is over and it was not seen', async () => {
    const context = setup();
    context.server.answer = () =>
      Promise.resolve(stateReply(9, { status: 'ended', linksUntil: 5 }));
    context.connection.start();
    context.socket().open();
    await finished(CLOSE.ended, context);
    expect(context.connection.phase).toBe('ended');
    expect(context.connection.state?.linksUntil).toBe(5);
    expect(context.calls).toEqual([{ path: '/api/j/K7QM/state', body: undefined }]);
  });

  it('does not ask again when the end was already received', async () => {
    const context = setup();
    context.live();
    context.socket().receive({ type: 'ended', linksUntil: 7 });
    expect(context.connection.phase).toBe('ended');
    expect(context.connection.state?.linksUntil).toBe(7);
    expect(context.socket().closed).toBe(true);
    await tick(200_000);
    expect(context.calls).toEqual([]);
    expect(context.sockets).toHaveLength(1);
    expect(context.connection.send({ type: 'react', kind: 'clap' })).toBe(false);
  });

  it('ends on a snapshot or a delta of an ended room', () => {
    const { connection, socket, live } = setup();
    live();
    socket().receive({ type: 'delta', seq: 2, patch: { status: 'ended', linksUntil: 3 } });
    expect(connection.phase).toBe('ended');
  });

  it.each([
    [CLOSE.unauthorized, 'unauthorized'],
    [CLOSE.replaced, 'replaced'],
  ] as const)('%i is final: %s', async (code, phase) => {
    const context = setup('remote');
    context.live();
    await finished(code, context);
    expect(context.connection.phase).toBe(phase);
    expect(context.calls).toEqual([]);
  });

  it('reads the links of a full room once and does not let it take part', async () => {
    const context = setup();
    context.server.answer = () => Promise.resolve(stateReply(2, { poll: openPoll }));
    context.connection.start();
    context.socket().open();
    await finished(CLOSE.full, context);
    expect(context.connection.phase).toBe('full');
    expect(context.connection.state).not.toBeNull();
    expect(context.calls).toHaveLength(1);
    expect(context.connection.send({ type: 'vote', choice: 'up' })).toBe(false);
    expect(context.connection.send({ type: 'react', kind: 'clap' })).toBe(false);
  });

  it('insists a few times when that single read cannot get through', async () => {
    const context = setup();
    context.connection.start();
    context.socket().open();
    await finished(CLOSE.full, context);
    expect(context.calls).toHaveLength(6);
  });

  it.each([
    [404, 'notFound'],
    [410, 'gone'],
  ] as const)('tells a %i apart after closing as not found', async (status, phase) => {
    const context = setup();
    context.server.answer = () => Promise.resolve(reply(status));
    context.connection.start();
    context.socket().open();
    await finished(CLOSE.notFound, context);
    expect(context.connection.phase).toBe(phase);
    expect(context.calls).toHaveLength(1);
  });

  it('keeps trying when the room exists after all', async () => {
    const { connection, sockets, socket, server } = setup();
    server.answer = () => Promise.resolve(stateReply(1));
    connection.start();
    socket().open();
    socket().drop(CLOSE.notFound);
    await tick(500);
    expect(connection.phase).toBe('reconnecting');
    expect(sockets).toHaveLength(2);
  });
});

describe('HTTP fallback', () => {
  /** Three sockets that fail without ever opening. */
  async function blocked(context: {
    connection: { start(): void };
    socket: () => FakeSocket;
    calls: Call[];
  }) {
    context.connection.start();
    for (const wait of [500, 1000]) {
      context.socket().drop();
      await tick(wait);
    }
    expect(context.calls).toEqual([]);
    context.socket().drop();
    await tick(0);
  }

  it('starts after three attempts that never opened, then polls every 20 s', async () => {
    const context = setup();
    context.server.answer = () => Promise.resolve(stateReply(4, { slide: 1 }));
    await blocked(context);
    expect(context.connection.phase).toBe('http');
    expect(context.connection.state?.title).toBe('Cidades que esfriam');
    expect(context.calls).toEqual([{ path: `/api/j/K7QM/state?pid=${PID}`, body: undefined }]);

    context.server.answer = () => Promise.resolve(reply(304));
    await tick(19_999);
    expect(context.calls).toHaveLength(1);
    await tick(1);
    expect(context.calls.at(-1)?.path).toBe(`/api/j/K7QM/state?pid=${PID}&since=4`);
    expect(context.connection.phase).toBe('http');
    expect(context.sockets).toHaveLength(3);
    context.connection.stop();
  });

  it('tries the socket again every two minutes and leaves the fallback when it opens', async () => {
    const context = setup();
    context.server.answer = () => Promise.resolve(stateReply(4));
    await blocked(context);
    await tick(120_000);
    expect(context.sockets).toHaveLength(4);
    context.socket().drop();
    expect(context.connection.phase).toBe('http');
    await tick(120_000);
    expect(context.sockets).toHaveLength(5);
    context.socket().open();
    context.socket().receive(snapshot(6));
    expect(context.connection.phase).toBe('live');
    const polls = context.calls.length;
    for (let round = 0; round < 4; round++) {
      await tick(25_000);
      context.socket().receive({ type: 'pong' });
    }
    expect(context.calls).toHaveLength(polls);
  });

  it('keeps the normal attempts while HTTP does not answer either', async () => {
    const context = setup();
    await blocked(context);
    expect(context.connection.phase).toBe('reconnecting');
    await tick(2000);
    expect(context.sockets).toHaveLength(4);
    context.connection.stop();
  });

  it('is not used where the socket has worked, until the phone changes network', async () => {
    const context = setup();
    context.server.answer = () => Promise.resolve(stateReply(4));
    context.live();
    for (const wait of [500, 1000, 2000, 4000]) {
      context.socket().drop();
      await tick(wait);
    }
    expect(context.calls).toEqual([]);
    expect(context.connection.phase).toBe('reconnecting');

    context.window.dispatchEvent(new Event('online'));
    for (const wait of [500, 1000, 0]) {
      context.socket().drop();
      await tick(wait);
    }
    expect(context.connection.phase).toBe('http');
    context.connection.stop();
  });

  it('is for the audience only', async () => {
    const context = setup('screen');
    await blocked(context);
    await tick(60_000);
    expect(context.calls).toEqual([]);
    context.connection.stop();
  });

  it('says the network is crowded on 429, and recovers when a place opens', async () => {
    const context = setup();
    context.server.answer = () => Promise.resolve(reply(429));
    await blocked(context);
    expect(context.connection.phase).toBe('crowded');
    expect(context.connection.send({ type: 'react', kind: 'clap' })).toBe(false);
    context.server.answer = () => Promise.resolve(stateReply(2));
    await tick(20_000);
    expect(context.connection.phase).toBe('http');
    context.connection.stop();
  });

  it('votes, reacts and counts clicks by POST', async () => {
    const context = setup();
    context.server.answer = (call) =>
      Promise.resolve(call.body ? reply(204) : stateReply(2, { poll: openPoll }));
    await blocked(context);
    expect(context.connection.send({ type: 'vote', choice: 'up' })).toBe(true);
    expect(context.connection.myVote).toEqual({ pollId: 1, choice: 'up' });
    expect(context.connection.send({ type: 'react', kind: 'clap' })).toBe(true);
    expect(context.connection.send({ type: 'clickLink', linkId: 'l1' })).toBe(true);
    await tick(0);
    expect(context.calls.filter((call) => call.body)).toEqual([
      { path: '/api/j/K7QM/vote', body: { pid: PID, choice: 'up' } },
      { path: '/api/j/K7QM/react', body: { pid: PID, kind: 'clap', count: 1 } },
      { path: '/api/j/K7QM/click', body: { pid: PID, linkId: 'l1' } },
    ]);
    // The accepted vote brings the count without waiting for the next poll, once the room has
    // had the time to batch it.
    expect(context.calls.filter((call) => !call.body)).toHaveLength(1);
    await tick(500);
    expect(context.calls.filter((call) => !call.body)).toHaveLength(2);
    expect(context.connection.myVote).toEqual({ pollId: 1, choice: 'up' });
    expect(context.refused).toEqual([]);
    context.connection.stop();
  });

  it('takes a refused vote or reaction back and says so', async () => {
    const context = setup();
    context.server.answer = (call) =>
      Promise.resolve(call.body ? reply(429) : stateReply(2, { poll: openPoll }));
    await blocked(context);
    context.connection.send({ type: 'vote', choice: 'up' });
    context.connection.send({ type: 'react', kind: 'clap' });
    await tick(0);
    expect(context.connection.myVote).toBeNull();
    expect(context.refused).toEqual(['vote', 'react']);
    context.connection.stop();
  });

  it('finishes when a poll finds the talk over or erased', async () => {
    const context = setup();
    context.server.answer = () => Promise.resolve(stateReply(2));
    await blocked(context);
    context.server.answer = () => Promise.resolve(stateReply(3, { status: 'ended' }));
    await tick(20_000);
    expect(context.connection.phase).toBe('ended');
    await tick(300_000);
    expect(context.sockets).toHaveLength(3);
    expect(context.calls).toHaveLength(2);
  });
});

describe('optimistic vote', () => {
  const mine = (choice: 'up' | 'down' | null) => ({ type: 'myVote', pollId: 1, choice });

  it('shows at once and stays when the server agrees', () => {
    const { connection, socket, refused, live } = setup();
    live({ poll: openPoll });
    expect(connection.send({ type: 'vote', choice: 'up' })).toBe(true);
    expect(connection.myVote).toEqual({ pollId: 1, choice: 'up' });
    socket().receive(mine('up'));
    expect(connection.myVote).toEqual({ pollId: 1, choice: 'up' });
    expect(refused).toEqual([]);
  });

  it('goes back when the server keeps something else', () => {
    const { connection, socket, refused, live } = setup();
    live({ poll: openPoll });
    connection.send({ type: 'vote', choice: 'down' });
    socket().receive(mine(null));
    expect(connection.myVote).toEqual({ pollId: 1, choice: null });
    expect(refused).toEqual(['vote']);
  });

  it('does not mistake the answer to an earlier tap for a refusal', () => {
    const { connection, socket, refused, live } = setup();
    live({ poll: openPoll });
    connection.send({ type: 'vote', choice: 'up' });
    connection.send({ type: 'vote', choice: 'down' });
    socket().receive(mine('up'));
    expect(connection.myVote).toEqual({ pollId: 1, choice: 'down' });
    socket().receive(mine('down'));
    expect(connection.myVote).toEqual({ pollId: 1, choice: 'down' });
    expect(refused).toEqual([]);
  });

  it('goes back when the connection drops before the answer', () => {
    const { connection, socket, refused, live } = setup();
    live({ poll: openPoll });
    socket().receive(mine('up'));
    connection.send({ type: 'vote', choice: 'down' });
    socket().drop();
    expect(connection.myVote).toEqual({ pollId: 1, choice: 'up' });
    expect(refused).toEqual(['vote']);
    connection.stop();
  });

  it('is not possible without an open poll', () => {
    const { connection, socket, live } = setup();
    live({ poll: { ...openPoll, open: false } });
    expect(connection.send({ type: 'vote', choice: 'up' })).toBe(false);
    expect(socket().messages()).toHaveLength(1);
  });
});

describe('reactions', () => {
  const reacts = (socket: FakeSocket) => socket.messages().filter((m) => m.type === 'react');

  it('sends the first at once and then at most one message a second', async () => {
    const { connection, socket, live } = setup();
    live();
    for (let tap = 0; tap < 9; tap++) connection.send({ type: 'react', kind: 'clap' });
    expect(reacts(socket())).toEqual([{ type: 'react', kind: 'clap', count: 1 }]);
    connection.send({ type: 'react', kind: 'heart' });
    await tick(999);
    expect(reacts(socket())).toHaveLength(1);
    await tick(1);
    // Eight taps were left; a message carries five at most.
    expect(reacts(socket()).at(-1)).toEqual({ type: 'react', kind: 'clap', count: 5 });
    await tick(1000);
    expect(reacts(socket()).at(-1)).toEqual({ type: 'react', kind: 'heart', count: 1 });
    await tick(5000);
    expect(reacts(socket())).toHaveLength(3);
  });

  it('keeps the gap even after the queue emptied', async () => {
    const { connection, socket, live } = setup();
    live();
    connection.send({ type: 'react', kind: 'clap' });
    await tick(400);
    connection.send({ type: 'react', kind: 'clap' });
    expect(reacts(socket())).toHaveLength(1);
    await tick(600);
    expect(reacts(socket())).toHaveLength(2);
  });

  it('drops what was waiting when the connection is lost', async () => {
    const { connection, socket, live } = setup();
    live();
    connection.send({ type: 'react', kind: 'clap' });
    connection.send({ type: 'react', kind: 'clap' });
    socket().drop();
    await tick(500);
    socket().open();
    await tick(2000);
    expect(reacts(socket())).toEqual([]);
    connection.stop();
  });
});

describe('images pushed over the socket', () => {
  const hashOf = (n: number) => n.toString(16).padStart(32, '0');
  const frame = (n: number) => {
    const bytes = new Uint8Array(20);
    bytes[15] = n;
    bytes.set([1, 2, 3, 4], 16);
    return bytes.buffer;
  };
  const slideAt = (n: number) => ({
    slide: n,
    maxSlideReached: n,
    slides: [{ n, title: 't', w: 1280, h: 720, h1280: hashOf(n), h1920: 'b' }],
  });

  let created: Blob[] = [];
  let revoked: string[] = [];
  beforeEach(() => {
    created = [];
    revoked = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation(
      (blob) => `blob:${created.push(blob as Blob)}`,
    );
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => void revoked.push(url));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A room whose server announced that images come over the socket. */
  function pushing<R extends Role = 'audience'>(role?: R) {
    const context = setup(role);
    context.connection.start();
    context.socket().open();
    context.socket().receive({ ...snapshot(1, slideAt(1)), images: 'ws' });
    return context;
  }

  it('expects the image of the current slide and keeps what arrives', async () => {
    const { connection, socket } = pushing();
    expect(connection.pushed?.awaited).toBe(hashOf(1));
    socket().binary(frame(1));
    expect(connection.pushed?.awaited).toBeNull();
    expect(connection.pushed?.urls.get(hashOf(1))).toBe('blob:1');
    expect(created[0]?.type).toBe('image/webp');
    expect(new Uint8Array(await (created[0] as Blob).arrayBuffer())).toEqual(
      new Uint8Array([1, 2, 3, 4]),
    );
    socket().receive({ type: 'delta', seq: 2, patch: slideAt(2) });
    expect(connection.pushed?.awaited).toBe(hashOf(2));
    socket().binary(frame(2));
    expect(connection.pushed?.awaited).toBeNull();
  });

  it('gives up after a moment, and tells the screens', async () => {
    const changes = vi.fn();
    const context = setup();
    const sockets: FakeSocket[] = [];
    const connection = new RoomConnection(
      'audience',
      'K7QM',
      {
        socket: (path, handlers) => {
          const socket = new FakeSocket(path, handlers);
          sockets.push(socket);
          return socket;
        },
        http: () => Promise.reject(new Error('offline')),
        now: () => Date.now(),
        random: () => 0,
        participantId: () => PID,
        window: context.window,
        document: context.document,
      },
      changes,
    );
    connection.start();
    sockets[0]?.open();
    sockets[0]?.receive({ ...snapshot(1, slideAt(1)), images: 'ws' });
    changes.mockClear();
    await tick(IMAGE_WAIT_MS - 1);
    expect(connection.pushed?.awaited).toBe(hashOf(1));
    expect(changes).not.toHaveBeenCalled();
    await tick(1);
    expect(connection.pushed?.awaited).toBeNull();
    expect(changes).toHaveBeenCalledOnce();
    connection.stop();
  });

  it('waits for nothing when the room announces nothing', () => {
    const { connection, socket, live } = setup();
    live(slideAt(1));
    socket().receive({ type: 'delta', seq: 2, patch: slideAt(2) });
    expect(connection.pushed).toBeNull();
  });

  it('does not wait for an image it already has, nor for a withheld one', () => {
    const { connection, socket } = pushing();
    socket().binary(frame(1));
    socket().receive({ type: 'delta', seq: 2, patch: slideAt(2) });
    socket().receive({ type: 'delta', seq: 3, patch: slideAt(1) });
    expect(connection.pushed?.awaited).toBeNull();
    const withheld = slideAt(3);
    socket().receive({
      type: 'delta',
      seq: 4,
      patch: { ...withheld, slides: [{ ...withheld.slides[0], h1280: null }] },
    });
    expect(connection.pushed?.awaited).toBeNull();
  });

  it('keeps the last twenty and revokes the older addresses', () => {
    const { connection, socket } = pushing();
    for (let n = 1; n <= KEPT_IMAGES; n++) socket().binary(frame(n));
    // Sent again: same address, and no longer the oldest.
    socket().binary(frame(1));
    expect(created).toHaveLength(KEPT_IMAGES);
    expect(revoked).toEqual([]);
    socket().binary(frame(KEPT_IMAGES + 1));
    expect(connection.pushed?.urls.size).toBe(KEPT_IMAGES);
    expect(connection.pushed?.urls.get(hashOf(1))).toBe('blob:1');
    expect(connection.pushed?.urls.has(hashOf(2))).toBe(false);
    expect(revoked).toEqual(['blob:2']);
    connection.stop();
  });

  it('stops expecting when the talk ends', () => {
    const { connection, socket } = pushing();
    socket().receive({ type: 'ended', linksUntil: 5 });
    expect(connection.pushed?.awaited).toBeNull();
  });

  it('is nothing to the screen', () => {
    const { connection, socket } = pushing('screen');
    socket().binary(frame(1));
    expect(created).toEqual([]);
    connection.stop();
  });
});

describe('the quiz', () => {
  it('goes to whoever listens for it, apart from the state of the room', async () => {
    const { connection, socket, live } = setup('screen');
    const heard: string[] = [];
    let opened = 0;
    connection.on('quiz', (message) => heard.push(message.type));
    connection.on('open', () => (opened += 1));
    live();
    const state = connection.state;
    socket().receive({ type: 'quizStatus', phase: 'lobby', round: 0, rounds: 3 });
    socket().receive({ type: 'quizPodium', places: [] });
    expect(heard).toEqual(['quizStatus', 'quizPodium']);
    expect(connection.state).toBe(state);

    // Each new socket says so, before the room says where the quiz stands.
    socket().drop();
    await tick(10_000);
    socket().open();
    expect(opened).toBe(2);
    connection.stop();
  });
});
