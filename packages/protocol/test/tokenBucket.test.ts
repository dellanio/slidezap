import { describe, expect, it } from 'vitest';
import { LIMITS } from '../src/limits.js';
import { takeTokens, type TokenBucket } from '../src/tokenBucket.js';

const rate = { burst: LIMITS.reactionBurst, refillMs: LIMITS.reactionRefillMs };

describe('takeTokens', () => {
  it('starts full and grants up to the burst', () => {
    expect(takeTokens(null, 3, 0, rate)).toEqual({
      granted: 3,
      bucket: { tokens: 2, updatedAt: 0 },
    });
    expect(takeTokens(null, 9, 0, rate).granted).toBe(5);
  });

  it('refills one token each interval, keeping the fraction', () => {
    const empty = takeTokens(null, 5, 0, rate).bucket;
    expect(takeTokens(empty, 1, 299, rate).granted).toBe(0);
    const first = takeTokens(empty, 5, 450, rate);
    expect(first).toEqual({ granted: 1, bucket: { tokens: 0, updatedAt: 300 } });
    expect(takeTokens(first.bucket, 1, 600, rate).granted).toBe(1);
  });

  it('never holds more than the burst, nor saves time while full', () => {
    const idle = takeTokens(takeTokens(null, 5, 0, rate).bucket, 5, 100_000, rate);
    expect(idle).toEqual({ granted: 5, bucket: { tokens: 0, updatedAt: 100_000 } });
  });

  it('does not change the bucket it receives', () => {
    const bucket: TokenBucket = { tokens: 2, updatedAt: 0 };
    takeTokens(bucket, 2, 10, rate);
    expect(bucket).toEqual({ tokens: 2, updatedAt: 0 });
  });

  it.each([0, -3, Number.NaN])('grants nothing for %s', (wanted) => {
    expect(takeTokens(null, wanted, 0, rate).granted).toBe(0);
  });

  it('gives nothing back when the clock goes backwards', () => {
    const bucket = { tokens: 0, updatedAt: 1_000 };
    expect(takeTokens(bucket, 1, 0, rate)).toEqual({ granted: 0, bucket });
  });
});
