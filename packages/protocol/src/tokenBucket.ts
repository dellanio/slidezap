/** Serializable, so it can travel with a socket through hibernation. */
export interface TokenBucket {
  tokens: number;
  /** Instant from which the next refill is counted. */
  updatedAt: number;
}

export interface TokenBucketRate {
  burst: number;
  refillMs: number;
}

/** A null bucket is a new, full one. Grants as many of the wanted tokens as there are. */
export function takeTokens(
  bucket: TokenBucket | null,
  wanted: number,
  now: number,
  { burst, refillMs }: TokenBucketRate,
): { granted: number; bucket: TokenBucket } {
  let tokens = burst;
  let updatedAt = now;
  if (bucket) {
    const refills = Math.max(0, Math.floor((now - bucket.updatedAt) / refillMs));
    if (bucket.tokens + refills < burst) {
      tokens = bucket.tokens + refills;
      // Keeps the fraction of a refill that has already elapsed.
      updatedAt = bucket.updatedAt + refills * refillMs;
    }
  }
  const granted = wanted > 0 ? Math.min(Math.floor(wanted), tokens) : 0;
  return { granted, bucket: { tokens: tokens - granted, updatedAt } };
}
