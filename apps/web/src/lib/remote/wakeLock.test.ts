import { describe, expect, it, vi } from 'vitest';
import { createWakeLock, type Sentinel } from './wakeLock.ts';

function fakeDocument() {
  return Object.assign(new EventTarget(), { visibilityState: 'visible' });
}

function fakeWakeLock() {
  const sentinels: (Sentinel & { released: boolean })[] = [];
  return {
    sentinels,
    request: vi.fn(async () => {
      const sentinel = {
        released: false,
        release: async () => {
          sentinel.released = true;
        },
      };
      sentinels.push(sentinel);
      return sentinel;
    }),
  };
}

describe('wake lock', () => {
  it('asks on the first touch only, and again when the tab comes back', async () => {
    const document = fakeDocument();
    const wakeLock = fakeWakeLock();
    const lock = createWakeLock({ wakeLock, document }, () => {});
    await lock.hold();
    await lock.hold();
    expect(wakeLock.request).toHaveBeenCalledTimes(1);

    // The browser drops the lock when the tab is hidden.
    await wakeLock.sentinels[0]?.release();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(wakeLock.request).toHaveBeenCalledTimes(2);
  });

  it('releases and stops asking', async () => {
    const document = fakeDocument();
    const wakeLock = fakeWakeLock();
    const lock = createWakeLock({ wakeLock, document }, () => {});
    await lock.hold();
    lock.release();
    expect(wakeLock.sentinels[0]?.released).toBe(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(wakeLock.request).toHaveBeenCalledTimes(1);
  });

  it('warns once when the browser has no such thing', async () => {
    const warn = vi.fn();
    const lock = createWakeLock({ document: fakeDocument() }, warn);
    await lock.hold();
    await lock.hold();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('unsupported');
  });

  it('warns when it is refused, asks again, and says when it is held at last', async () => {
    const warn = vi.fn();
    const held = vi.fn();
    const wakeLock = fakeWakeLock();
    wakeLock.request.mockRejectedValueOnce(new Error('NotAllowedError'));
    wakeLock.request.mockRejectedValueOnce(new Error('NotAllowedError'));
    const lock = createWakeLock({ wakeLock, document: fakeDocument() }, warn, held);
    await lock.hold();
    await lock.hold();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('denied');
    expect(held).not.toHaveBeenCalled();
    await lock.hold();
    expect(held).toHaveBeenCalledTimes(1);
  });
});
