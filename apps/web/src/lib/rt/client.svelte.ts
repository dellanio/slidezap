import type { Metrics, Role, ViewByRole } from '@slidezap/protocol';
import {
  RoomConnection,
  type ConnectionDeps,
  type MyVote,
  type SocketHandlers,
} from './connection.ts';
import { participantId } from './pid.ts';
import type { Phase, PushedImages, RoomClient } from './types.ts';

const HTTP_TIMEOUT_MS = 10_000;

/** Anything left out comes from the browser. */
export type RoomClientOptions = Partial<ConnectionDeps>;

function browserSocket(path: string, handlers: SocketHandlers) {
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(`${scheme}//${location.host}${path}`);
  socket.binaryType = 'arraybuffer';
  socket.onopen = () => handlers.open();
  socket.onmessage = (event) => handlers.message(event.data);
  // `error` is always followed by `close`, which carries the code.
  socket.onclose = (event) => handlers.close(event.code);
  return {
    send: (data: string) => socket.send(data),
    close() {
      socket.onopen = socket.onmessage = socket.onclose = null;
      socket.close(1000);
    },
  };
}

function browserHttp(path: string, body?: unknown) {
  const signal = AbortSignal.timeout?.(HTTP_TIMEOUT_MS);
  return fetch(path, {
    cache: 'no-store',
    signal,
    ...(body !== undefined && {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      // A link click posts while the browser is opening the new tab.
      keepalive: true,
    }),
  });
}

function browserDeps(options: RoomClientOptions): ConnectionDeps {
  return {
    socket: browserSocket,
    http: browserHttp,
    now: () => Date.now(),
    random: () => Math.random(),
    participantId,
    window,
    document,
    ...options,
  };
}

export function createRoomClient<R extends Role>(
  role: R,
  code: string,
  options: RoomClientOptions = {},
): RoomClient<R> {
  let phase = $state.raw<Phase>('connecting');
  let state = $state.raw<ViewByRole[R] | null>(null);
  let metrics = $state.raw<Metrics | null>(null);
  let myVote = $state.raw<MyVote | null>(null);
  let pushed = $state.raw<PushedImages | null>(null);

  const connection: RoomConnection<R> = new RoomConnection(role, code, browserDeps(options), () => {
    phase = connection.phase;
    state = connection.state;
    metrics = connection.metrics;
    pushed = connection.pushed;
    const next = connection.myVote;
    if (next?.pollId !== myVote?.pollId || next?.choice !== myVote?.choice) myVote = next;
  });

  return {
    get phase() {
      return phase;
    },
    get state() {
      return state;
    },
    get metrics() {
      return metrics;
    },
    get myVote() {
      return myVote;
    },
    get pushed() {
      return pushed;
    },
    now: () => connection.now(),
    send: (message) => connection.send(message),
    on: (event, listener) => connection.on(event, listener),
    start: () => connection.start(),
    stop: () => connection.stop(),
  };
}
