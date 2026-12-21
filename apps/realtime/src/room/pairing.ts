import { LIMITS, type DeviceStatus, type PairKind } from '@slidezap/protocol';
import { randomPin, randomSecret, safeEqual, sha256Hex } from '../lib/crypto.js';
import type { Result } from './rpc.js';
import type { RoomStore } from './store.js';

/*
 * Only hashes are stored. Hashing is asynchronous and other requests may run while it does, so
 * callers hash first and then call the synchronous functions here: check and consume are one step.
 */

/** A PIN to type on the screen, or a secret that travels in the remote's QR code. */
export async function newSecret(kind: PairKind): Promise<{ secret: string; hash: string }> {
  const secret = kind === 'screen' ? randomPin() : randomSecret();
  return { secret, hash: await sha256Hex(secret) };
}

/** Trades a PIN or QR secret, once, for the room token whose hash is given. */
export function redeem(
  store: RoomStore,
  kind: PairKind,
  secretHash: string,
  tokenHash: string,
  now: number,
): Result<null> {
  const pairing = store.pairing(kind);
  if (!pairing) return { ok: false, code: 'pin_expired' };
  if (now >= pairing.expiresAt) {
    store.deletePairing(kind);
    return { ok: false, code: 'pin_expired' };
  }
  if (!safeEqual(pairing.secretHash, secretHash)) {
    // Only the PIN is short enough to guess. Counting the QR secret would only help a saboteur.
    if (kind === 'screen') {
      if (pairing.errors + 1 >= LIMITS.pinErrors) {
        store.deletePairing(kind);
        return { ok: false, code: 'pin_expired' };
      }
      store.addPairingError(kind);
    }
    return { ok: false, code: 'pin_invalid' };
  }
  store.deletePairing(kind);
  store.replaceToken(kind, tokenHash, now);
  return { ok: true, value: null };
}

export function holdsToken(store: RoomStore, kind: PairKind, tokenHash: string): boolean {
  return store.tokenHashes(kind).some((hash) => safeEqual(hash, tokenHash));
}

export function deviceStatus(
  store: RoomStore,
  kind: PairKind,
  connected: boolean,
  now: number,
): DeviceStatus {
  if (connected) return 'online';
  const pairing = store.pairing(kind);
  const pending = pairing !== null && now < pairing.expiresAt;
  return pending || store.tokenHashes(kind).length > 0 ? 'waiting' : 'offline';
}
