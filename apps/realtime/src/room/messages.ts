import {
  CLOSE,
  LIMITS,
  ROOM_CEILINGS,
  takeTokens,
  type MessageByRole,
  type Role,
} from '@slidezap/protocol';
import { messageSchemaFor } from '@slidezap/protocol/schemas';
import * as v from 'valibot';
import type { LiveRoom } from './live.js';
import { isQuizMessage, type QuizMessage } from './quiz.js';
import { attachmentOf, close, send, type Attachment } from './sockets.js';

const encoder = new TextEncoder();
const FRAME_RATE = {
  burst: ROOM_CEILINGS.audienceMessageBurst,
  refillMs: ROOM_CEILINGS.audienceMessageRefillMs,
};
/** The free plan counts twenty messages received as one request. */
const REQUESTS_PER_MESSAGE = 1 / 20;

/** False when an audience socket is over its allowance. Updates the attachment. */
function withinRate(attachment: Attachment, now: number): boolean {
  const refilled = takeTokens(attachment.frames, 0, now, FRAME_RATE).bucket;
  // Quiet long enough to have the whole allowance back: past excess is forgotten.
  if (refilled.tokens === FRAME_RATE.burst) attachment.dropped = 0;
  const { granted, bucket } = takeTokens(refilled, 1, now, FRAME_RATE);
  attachment.frames = bucket;
  if (granted > 0) return true;
  attachment.dropped += 1;
  return false;
}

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
  if (attachment.role === 'audience' && !withinRate(attachment, now)) {
    // Dropped without an answer and without work, but it still counts against the plan.
    attachment.seenAt = now;
    ws.serializeAttachment(attachment);
    room.usage.request(REQUESTS_PER_MESSAGE);
    if (attachment.dropped >= ROOM_CEILINGS.droppedMessagesBeforeClose) close(ws, CLOSE.excess);
    return;
  }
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
  room.usage.request(REQUESTS_PER_MESSAGE);

  if (message.type === 'end') {
    await endRoom();
    return;
  }
  if (isQuizMessage(message)) {
    await room.quiz.command(ws, attachment, message, now);
  } else if (!room.quiz.blocks(ws, message, now)) {
    dispatch(room, ws, attachment, message, now);
    room.quiz.follow(ws, message, now);
  }
  await room.timers.touch(now);
}

type Message = Exclude<MessageByRole[Role], { type: 'end' } | QuizMessage>;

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
      if (!pid || !room.counts(pid, now)) return;
      attachment.bucket = room.react(message.kind, message.count ?? 1, attachment.bucket, now);
      ws.serializeAttachment(attachment);
      return;
    case 'vote': {
      // A vote that is not taken is answered with the one that stands.
      const mine = pid ? room.vote(pid, message.choice, now)?.mine : null;
      if (mine) send(ws, { type: 'myVote', ...mine });
      return;
    }
    case 'clickLink':
      if (pid && room.counts(pid, now)) room.click(pid, message.linkId);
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
