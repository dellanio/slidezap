import { CLOSE, LIMITS, type MessageByRole, type Role } from '@slidezap/protocol';
import { messageSchemaFor } from '@slidezap/protocol/schemas';
import * as v from 'valibot';
import type { LiveRoom } from './live.js';
import { attachmentOf, close, send, type Attachment } from './sockets.js';

const encoder = new TextEncoder();

function tooLarge(raw: string | ArrayBuffer): boolean {
  if (typeof raw !== 'string') return raw.byteLength > LIMITS.wsMessageBytes;
  return (
    raw.length > LIMITS.wsMessageBytes || encoder.encode(raw).byteLength > LIMITS.wsMessageBytes
  );
}

function parse(role: Role, raw: string | ArrayBuffer): MessageByRole[Role] | null {
  if (typeof raw !== 'string') return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  const result = v.safeParse(messageSchemaFor(role), data);
  return result.success ? result.output : null;
}

/** One frame from a socket. The role comes from the path it connected on, never from the frame. */
export async function handleMessage(
  room: LiveRoom,
  ws: WebSocket,
  raw: string | ArrayBuffer,
  endRoom: () => Promise<unknown>,
): Promise<void> {
  if (tooLarge(raw)) return close(ws, CLOSE.excess);

  const now = Date.now();
  const attachment = attachmentOf(ws);
  const message = parse(attachment.role, raw);
  attachment.seenAt = now;
  attachment.invalid = message ? 0 : attachment.invalid + 1;
  ws.serializeAttachment(attachment);
  if (!message) {
    if (attachment.invalid >= LIMITS.invalidMessagesInARow) close(ws, CLOSE.excess);
    return;
  }

  const found = room.lookup(now);
  if (!found.ok || found.record.state.status === 'ended') return;
  // The free plan counts twenty messages received as one request.
  room.usage.request(1 / 20);

  if (message.type === 'end') {
    await endRoom();
    return;
  }
  dispatch(room, ws, attachment, message, now);
  await room.timers.touch(now);
}

type Message = Exclude<MessageByRole[Role], { type: 'end' }>;

function dispatch(
  room: LiveRoom,
  ws: WebSocket,
  attachment: Attachment,
  message: Message,
  now: number,
): void {
  const { pid, role } = attachment;
  switch (message.type) {
    case 'sync': {
      const record = room.record();
      if (record) room.outbox.snapshot(ws, record, role);
      return;
    }
    case 'ping':
      send(ws, { type: 'pong' });
      // The remote's ping is also when the room checks whether the screen went silent.
      if (role === 'remote') room.outbox.metricsChanged();
      return;
    case 'hello': {
      // The first id of a connection sticks, so one socket cannot vote as many devices.
      if (!pid) {
        attachment.pid = message.participantId;
        ws.serializeAttachment(attachment);
        room.see(message.participantId, now);
        room.presenceChanged(now);
      }
      const mine = room.myVote(attachment.pid ?? message.participantId);
      if (mine) send(ws, { type: 'myVote', ...mine });
      return;
    }
    case 'react':
      if (!pid) return;
      attachment.bucket = room.react(message.kind, message.count ?? 1, attachment.bucket, now);
      ws.serializeAttachment(attachment);
      return;
    case 'vote': {
      const mine = pid ? room.vote(pid, message.choice, now) : null;
      if (mine) send(ws, { type: 'myVote', ...mine });
      return;
    }
    case 'clickLink':
      if (pid) room.click(pid, message.linkId);
      return;
    case 'ready':
      if (message.offlineSlide !== undefined) {
        room.apply({ type: 'goto', slide: message.offlineSlide }, now);
      }
      return;
    case 'pointer':
      room.point(message, now);
      return;
    default:
      room.apply(message, now);
  }
}
