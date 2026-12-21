/** Opening a room from a presentation, and why it may not work. */
import { ApiError, type Api } from '../api/client.ts';

export type OpenRoomResult =
  | { kind: 'opened'; id: string }
  | { kind: 'email' | 'alreadyLive' | 'closed' | 'notReady' | 'deckMissing' }
  | { kind: 'failed'; error: unknown };

export async function openRoom(
  api: Pick<Api, 'createRoom' | 'config'>,
  deckId: string,
): Promise<OpenRoomResult> {
  try {
    const { id } = await api.createRoom(deckId);
    return { kind: 'opened', id };
  } catch (error) {
    const code = error instanceof ApiError ? error.code : null;
    if (code === 'email_not_verified') return { kind: 'email' };
    if (code === 'room_already_live') return { kind: 'alreadyLive' };
    if (code === 'images_missing') return { kind: 'notReady' };
    if (code === 'not_found') return { kind: 'deckMissing' };
    if (code === 'unavailable') {
      const open = await api.config().then(
        (config) => config.roomsOpen,
        () => true,
      );
      if (!open) return { kind: 'closed' };
    }
    return { kind: 'failed', error };
  }
}
