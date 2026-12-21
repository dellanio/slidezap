import { applyPatch } from './patch.js';
import type { PublicState, ServerMessage } from './types.js';

export interface Client<V extends PublicState = PublicState> {
  seq: number;
  state: V | null;
  /** Add it to the device clock to get the server clock. */
  clockOffset: number;
  /** A delta was missed: ask for a new snapshot with `sync`. */
  stale: boolean;
}

export function initialClient<V extends PublicState = PublicState>(): Client<V> {
  return { seq: 0, state: null, clockOffset: 0, stale: false };
}

/**
 * The only way a client takes in server messages. Messages that carry no state (burst, pointer,
 * metrics, myVote, pong) and repeated deltas give the same object back.
 */
export function reduce<V extends PublicState = PublicState>(
  client: Client<V>,
  message: ServerMessage<V>,
  deviceNow: number,
): Client<V> {
  switch (message.type) {
    case 'snapshot':
      return {
        seq: message.seq,
        state: message.state,
        clockOffset: message.now - deviceNow,
        stale: false,
      };
    case 'delta':
      if (client.state && message.seq <= client.seq) return client;
      if (client.state && message.seq === client.seq + 1) {
        return { ...client, seq: message.seq, state: applyPatch(client.state, message.patch) };
      }
      return client.stale ? client : { ...client, stale: true };
    case 'ended':
      if (!client.state) return client;
      return {
        ...client,
        state: { ...client.state, status: 'ended', linksUntil: message.linksUntil },
      };
    default:
      return client;
  }
}
