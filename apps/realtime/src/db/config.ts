/* `config/app`: the switches of the service. */
import type { ConfigResponse } from '@slidezap/protocol';
import type { Env } from '../env.js';
import type { Firestore } from './client.js';

const TTL_MS = 60_000;

/** The ones kept in the database. */
export type Switches = Pick<ConfigResponse, 'signupMode' | 'roomsOpen' | 'uploadsOpen'>;

const DEFAULTS: Switches = { signupMode: 'invite', roomsOpen: true, uploadsOpen: true };

let cached: { project: string; value: Switches; until: number } | null = null;

export function clearConfigCache(): void {
  cached = null;
}

export function configStore(db: Firestore, env: Env) {
  return {
    async get(): Promise<Switches> {
      const project = env.FIREBASE_PROJECT_ID;
      const known = cached?.project === project ? cached : null;
      if (known && Date.now() < known.until) return known.value;
      try {
        const [doc] = await db.get(['config/app']);
        const data = doc?.data ?? {};
        const value: Switches = {
          signupMode: data['signupMode'] === 'open' ? 'open' : DEFAULTS.signupMode,
          roomsOpen: data['roomsOpen'] !== false,
          uploadsOpen: data['uploadsOpen'] !== false,
        };
        cached = { project, value, until: Date.now() + TTL_MS };
        return value;
      } catch (error) {
        // A short outage keeps the last known switches.
        if (known) return known.value;
        throw error;
      }
    },
  };
}
