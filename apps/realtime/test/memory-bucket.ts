import { vi } from 'vitest';
import type { Bucket } from '../src/deck/bucket.js';
import { DeckDO } from '../src/deck/DeckDO.js';

/** Gives every deck a bucket in memory, until `vi.restoreAllMocks()`. */
export function useMemoryBucket() {
  const objects = new Map<string, ArrayBuffer>();
  /** The keys that were asked for, in order. */
  const reads: string[] = [];
  const bucket: Bucket = {
    put: async (key, data) => void objects.set(key, data),
    get: async (key) => {
      reads.push(key);
      return objects.get(key) ?? null;
    },
    clear: async (prefix, keep) => {
      for (const key of [...objects.keys()]) {
        if (key.startsWith(prefix) && !keep?.has(key)) objects.delete(key);
      }
    },
  };
  vi.spyOn(DeckDO.prototype, 'bucket', 'get').mockImplementation(() => bucket);
  return { bucket, objects, reads };
}
