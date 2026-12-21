import { describe, expect, it, vi } from 'vitest';

vi.mock('valibot', () => {
  throw new Error('valibot was loaded');
});

describe('package index', () => {
  it('never loads valibot, which would weigh on the audience page', async () => {
    const index = await import('../src/index.js');
    expect(Object.keys(index)).toEqual(
      expect.arrayContaining(['viewFor', 'applyCommand', 'reduce', 'parseCode', 'LIMITS']),
    );
    // Proves the trap works: the schemas do import it.
    await expect(import('../src/schemas.js')).rejects.toThrow();
  });
});
