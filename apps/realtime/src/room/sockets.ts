import type { CloseCode, Role, ServerMessage, TokenBucket } from '@slidezap/protocol';

/** Travels with each socket through hibernation. */
export interface Attachment {
  role: Role;
  /** Audience only, set by `hello`. */
  pid: string | null;
  /** Reaction allowance of this connection. */
  bucket: TokenBucket | null;
  /** Audience only: message allowance of this connection, and how often it was exceeded. */
  frames: TokenBucket | null;
  dropped: number;
  /** Invalid messages in a row. */
  invalid: number;
  connectedAt: number;
  /** Last message that reached the room. Auto-answered pings are tracked by the runtime. */
  seenAt: number;
}

export function newAttachment(role: Role, now: number): Attachment {
  return {
    role,
    pid: null,
    bucket: null,
    frames: null,
    dropped: 0,
    invalid: 0,
    connectedAt: now,
    seenAt: now,
  };
}

export function attachmentOf(ws: WebSocket): Attachment {
  return ws.deserializeAttachment() as Attachment;
}

export function isOpen(ws: WebSocket): boolean {
  return ws.readyState === WebSocket.READY_STATE_OPEN;
}

export function openSockets(ctx: DurableObjectState, role?: Role): WebSocket[] {
  return ctx.getWebSockets(role).filter(isOpen);
}

function sendText(ws: WebSocket, text: string): void {
  try {
    ws.send(text);
  } catch {
    // The peer is already gone; its close event does the bookkeeping.
  }
}

export function send(ws: WebSocket, message: ServerMessage): void {
  sendText(ws, JSON.stringify(message));
}

export function sendBytes(ws: WebSocket, data: ArrayBuffer): void {
  try {
    ws.send(data);
  } catch {
    // The peer is already gone; its close event does the bookkeeping.
  }
}

export function broadcast(sockets: readonly WebSocket[], message: ServerMessage): void {
  if (sockets.length === 0) return;
  const text = JSON.stringify(message);
  for (const ws of sockets) sendText(ws, text);
}

export function close(ws: WebSocket, code: CloseCode): void {
  try {
    ws.close(code);
  } catch {
    // Already closed.
  }
}

/** A browser only learns why it was turned away if the socket opens and then closes. */
export function rejectSocket(code: CloseCode, headers?: Record<string, string>): Response {
  const { 0: client, 1: server } = new WebSocketPair();
  server.accept();
  server.close(code);
  return new Response(null, { status: 101, webSocket: client, ...(headers && { headers }) });
}
