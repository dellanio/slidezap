/** The room-ready screen: its headline and the secrets it is showing. */
import type { DeviceStatus, PairKind, PairStartResponse } from '@slidezap/protocol';

export type RoomHeadline = 'needScreen' | 'needRemote' | 'allSet';

export function roomHeadline(screen: DeviceStatus, remote: DeviceStatus): RoomHeadline {
  if (screen !== 'online') return 'needScreen';
  return remote === 'online' ? 'allSet' : 'needRemote';
}

/** A PIN or a remote address that was issued and may still be used. */
export interface Issued {
  secret: string;
  expiresAt: number;
}

export const issuedFrom = (answer: PairStartResponse): Issued => ({
  secret: 'pin' in answer ? answer.pin : answer.url,
  expiresAt: answer.expiresAt,
});

type SessionStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const PREFIX = 'slidezap.pair.';
const keyOf = (roomId: string, kind: PairKind) => `${PREFIX}${roomId}.${kind}`;

/**
 * Kept for the tab, so that reloading the page does not replace a PIN somebody is typing. Gone
 * when the tab closes.
 */
export function pairMemory(store: () => SessionStore) {
  return {
    get(roomId: string, kind: PairKind, now: number): Issued | null {
      try {
        const value = JSON.parse(store().getItem(keyOf(roomId, kind)) ?? 'null') as Issued | null;
        const ok = typeof value?.secret === 'string' && typeof value.expiresAt === 'number';
        return ok && value.expiresAt > now ? value : null;
      } catch {
        return null;
      }
    },
    set(roomId: string, kind: PairKind, issued: Issued): void {
      try {
        store().setItem(keyOf(roomId, kind), JSON.stringify(issued));
      } catch {
        // Without storage a reload issues a new one.
      }
    },
    forget(roomId: string, kind: PairKind): void {
      try {
        store().removeItem(keyOf(roomId, kind));
      } catch {
        // Nothing was kept.
      }
    },
  };
}

export const minutesLeft = (expiresAt: number, now: number) =>
  Math.max(0, Math.ceil((expiresAt - now) / 60_000));

/** A touch screen as narrow as a phone or a small tablet: it is the control, not the computer. */
export const PHONE_QUERY = '(pointer: coarse) and (max-width: 900px)';
