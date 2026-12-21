import { describe, expect, it } from 'vitest';
import {
  connectDevice,
  join,
  nextBatch,
  openTestRoom,
  sleep,
  type TestSocket,
} from './room-helpers.js';

const PHONES = 200;
/** The full 30 s run belongs to the load script. */
const STORM_MS = 3_000;
const BATCHED = new Set(['delta', 'burst', 'metrics']);

/** The most batched messages that arrived within any window a little under one second. */
function busiestSecond(socket: TestSocket, from: number): number {
  const times = socket.times.filter(
    (time, i) => i >= from && BATCHED.has(String(socket.messages[i]?.type)),
  );
  let worst = 0;
  for (let start = 0, end = 0; end < times.length; end += 1) {
    while ((times[end] as number) - (times[start] as number) >= 900) start += 1;
    worst = Math.max(worst, end - start + 1);
  }
  return worst;
}

describe('a storm of reactions', () => {
  it('[T10] sends each client at most 4 messages a second with 200 phones reacting', async () => {
    const room = await openTestRoom();
    const remote = await connectDevice(room, 'remote');
    const screen = await connectDevice(room, 'screen');
    remote.send({ type: 'poll', open: true });
    await remote.settle();
    const phones = await Promise.all(Array.from({ length: PHONES }, (_, i) => join(room.code, i)));
    await nextBatch();

    const clients = [remote, screen, ...phones];
    const from = clients.map((client) => client.messages.length);
    const started = Date.now();
    let round = 0;
    while (Date.now() - started < STORM_MS) {
      // Votes keep deltas pending too, so both kinds of batch compete.
      phones.forEach((phone, i) => {
        phone.send({ type: 'react', kind: i % 2 ? 'clap' : 'heart' });
        if (i % 20 === 0) phone.send({ type: 'vote', choice: round % 2 ? 'up' : 'down' });
      });
      round += 1;
      await sleep(100);
    }
    await nextBatch();
    await nextBatch();
    const turns = Math.ceil((Date.now() - started) / 250);

    clients.forEach((client, i) => {
      const received = client.messages
        .slice(from[i])
        .filter((message) => BATCHED.has(message.type)).length;
      expect(received).toBeGreaterThan(3);
      expect(received).toBeLessThanOrEqual(turns);
      expect(busiestSecond(client, from[i] as number)).toBeLessThanOrEqual(4);
    });
    // Metrics still get through while deltas keep coming.
    expect(remote.of('metrics').length).toBeGreaterThan(1);
    expect(remote.of('delta').length).toBeGreaterThan(2);
    // A burst that meets a pending delta travels inside it.
    expect(phones[1]?.of('delta').some((delta) => delta.burst)).toBe(true);
  }, 30_000);
});
