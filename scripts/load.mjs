// Load test of one room: many audience sockets, with the remote and the screen driven by the
// script. Meant for a local Worker (`wrangler dev` on a demo project).
//
//   node scripts/load.mjs --url http://localhost:8787 --dev-room \
//     --connections 150 --seconds 30 [--react] [--images ws|http] [--json]
//
// The exit code is 0 when every phone the room can take is still connected and on the last slide,
// and every phone above the capacity was closed with 4003. See docs/LOAD-TEST.md.
//
// `--dev-room` opens a room of its own, as a new account of the panel would. It needs the Auth and
// Firestore emulators the Worker uses, found through FIREBASE_AUTH_EMULATOR_HOST (default
// 127.0.0.1:9099) and FIRESTORE_EMULATOR_HOST (default 127.0.0.1:8080).
//
// Against a room that already exists, give `--code CODE`, and `--remote-url URL` (the remote
// address with its secret) to drive the slides from here.
//
//   --react-every MS  how often each phone reacts with --react (default 1000, as the page does)
//   --nav-every MS    how often the slide changes (default 2000; 0 never changes it)
//   --capacity N      phones one room takes (default 300)
//   --images ws    wait for the image on the socket, as a phone does when the room announces it
//   --images http  always ask for it over HTTP (default)
//   --no-deflate   do not offer WebSocket compression (browsers do offer it)
//   --origin URL   `Origin` header, when the Worker expects another than `--url`
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import WebSocket from 'ws';

const { values: args } = parseArgs({
  options: {
    url: { type: 'string' },
    code: { type: 'string' },
    connections: { type: 'string', default: '150' },
    seconds: { type: 'string', default: '30' },
    react: { type: 'boolean', default: false },
    'react-every': { type: 'string', default: '1000' },
    'nav-every': { type: 'string', default: '2000' },
    capacity: { type: 'string', default: '300' },
    images: { type: 'string', default: 'http' },
    'remote-url': { type: 'string' },
    'dev-room': { type: 'boolean', default: false },
    'no-deflate': { type: 'boolean', default: false },
    origin: { type: 'string' },
    json: { type: 'boolean', default: false },
  },
});

const connections = Number(args.connections);
const seconds = Number(args.seconds);
const reactEveryMs = Number(args['react-every']);
const navEveryMs = Number(args['nav-every']);
const capacity = Number(args.capacity);
if (
  !args.url ||
  !(args.code || args['dev-room']) ||
  !['ws', 'http'].includes(args.images) ||
  !(Number.isInteger(connections) && connections > 0) ||
  !(seconds > 0) ||
  !(reactEveryMs > 0) ||
  !(navEveryMs >= 0) ||
  !(Number.isInteger(capacity) && capacity > 0)
) {
  console.error(
    'usage: node scripts/load.mjs --url URL (--code CODE | --dev-room) [--connections N]\n' +
      '  [--seconds S] [--react] [--react-every MS] [--nav-every MS] [--capacity N]\n' +
      '  [--images ws|http] [--remote-url URL] [--no-deflate] [--origin URL] [--json]',
  );
  process.exit(2);
}

const base = new URL(args.url).origin;
const socketBase = base.replace(/^http/, 'ws');
const origin = args.origin ?? base;

const RAMP_MS = 2000;
const JOIN_TIMEOUT_MS = 20_000;
const ROOM_FULL = 4003;
const PING_EVERY_MS = 25_000;
const PING = '{"type":"ping"}';
/** As the audience page: how long it waits for a frame before asking over HTTP. */
const IMAGE_WAIT_MS = 1500;

const now = () => performance.now();

// ------------------------------------------------------------ room

/** A 1×1 WebP padded with a chunk no decoder knows: the server only checks the hash. */
function fakeWebp(length) {
  const tiny = Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64');
  const header = Buffer.alloc(8);
  const padding = 2 * Math.floor((length - tiny.length - header.length) / 2);
  header.write('XTRA', 0, 'ascii');
  header.writeUInt32LE(padding, 4);
  const image = Buffer.concat([tiny, header, randomBytes(padding)]);
  image.writeUInt32LE(image.length - 8, 4);
  return image;
}

/** A call that must work. Bytes go as they are, anything else as JSON. */
async function send(url, { method = 'POST', body, headers = {} } = {}) {
  const json = body !== undefined && !Buffer.isBuffer(body);
  const response = await fetch(url, {
    method,
    headers: json ? { 'content-type': 'application/json', ...headers } : headers,
    body: json ? JSON.stringify(body) : body,
  });
  if (!response.ok) {
    throw new Error(`${method} ${new URL(url).pathname} answered ${response.status}`);
  }
  return response;
}

const post = (path, body) => send(base + path, { body });

/** A new account of the demo project: e-mail confirmed and invited. */
async function createAccount() {
  const project = 'demo-slidezap';
  const auth = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'}`;
  const firestore = `http://${process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'}`;
  const identity = async (path, body) =>
    (await send(`${auth}/identitytoolkit.googleapis.com/v1/${path}?key=demo-key`, { body })).json();

  const email = `load-${randomUUID()}@example.com`;
  const credentials = { email, password: randomUUID(), returnSecureToken: true };
  const { idToken } = await identity('accounts:signUp', credentials);
  await identity('accounts:sendOobCode', { requestType: 'VERIFY_EMAIL', idToken });
  const sent = await send(`${auth}/emulator/v1/projects/${project}/oobCodes`, { method: 'GET' });
  const { oobCodes } = await sent.json();
  await send(oobCodes.findLast((code) => code.email === email).oobLink, { method: 'GET' });

  const invite = createHash('sha256').update(email).digest('hex');
  await send(
    `${firestore}/v1/projects/${project}/databases/(default)/documents/invites/${invite}`,
    {
      method: 'PATCH',
      headers: { authorization: 'Bearer owner' },
      body: { fields: { usedBy: { nullValue: null }, usedAt: { nullValue: null } } },
    },
  );
  // A token issued after the confirmation carries it.
  const signedIn = await identity('accounts:signInWithPassword', credentials);
  return { authorization: `Bearer ${signedIn.idToken}` };
}

/** A room of its own, with images of a realistic size (60 to 120 KB) for the phones. */
async function createDevRoom() {
  const changes = navEveryMs ? Math.floor((seconds * 1000) / navEveryMs) : 0;
  const count = Math.min(120, changes + 2);
  const headers = await createAccount();
  const api = async (method, path, body, extra = {}) => {
    const response = await send(base + path, { method, body, headers: { ...headers, ...extra } });
    return response.status === 204 ? undefined : response.json();
  };
  // The first visit creates the account.
  await api('GET', '/api/me');
  const { deck } = await api('POST', '/api/decks', { title: 'Load test', slideCount: count });
  const slides = [];
  for (let n = 1; n <= count; n += 1) {
    // Only the 1280 image reaches a phone, so the 1920 one is small and the deck stays in bounds.
    for (const [size, data] of [
      [1280, fakeWebp(60_000 + Math.floor(Math.random() * 60_000))],
      [1920, fakeWebp(2_000)],
    ]) {
      await api('PUT', `/api/decks/${deck.id}/slides/${n}/${size}`, data, {
        'content-type': 'image/webp',
        'x-content-sha256': createHash('sha256').update(data).digest('hex'),
      });
    }
    slides.push({ n, title: `Slide ${n}`, w: 1280, h: 720 });
  }
  await api('POST', `/api/decks/${deck.id}/finish`, { slides });
  const { id, code } = await api('POST', '/api/rooms', { deckId: deck.id });
  const { pin } = await api('POST', `/api/rooms/${id}/pair`, { kind: 'screen' });
  const { url } = await api('POST', `/api/rooms/${id}/pair`, { kind: 'remote' });
  return { code, screenPin: pin, remoteUrl: url };
}

async function pairedSocket(code, kind, secret) {
  const response = await post('/api/pair', { code, kind, secret });
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
  const socket = new WebSocket(`${socketBase}/ws/${code}/${kind}`, {
    origin,
    headers: { Cookie: cookie },
  });
  await new Promise((resolve, reject) => {
    socket.once('message', resolve);
    socket.once('close', (status) => reject(new Error(`${kind} closed with ${status}`)));
    socket.once('error', reject);
  });
  socket.on('error', () => {});
  return socket;
}

// ------------------------------------------------------------ measures

const measures = {
  latency: [],
  image: [],
  joinImage: [],
  closed: {},
  errors: 0,
  httpRequests: 0,
  httpFailures: 0,
  httpBytes: 0,
  frames: 0,
  frameBytes: 0,
  textBytes: 0,
  fallbacks: 0,
};
/** When the remote asked for each slide. */
const askedAt = new Map();
let measuring = false;
let closing = false;
const abort = new AbortController();

class Phone {
  pid = randomBytes(16).toString('hex');
  deckId = '';
  slide = 0;
  hashes = new Map();
  /** Images this device has: immutable, so never asked for twice. */
  cache = new Set();
  waiting = null;
  announced = false;
  joined = false;
  open = false;
  /** Arrival times while measuring, of text messages and of everything. */
  texts = [];
  all = [];
  /** Text messages apart: sent at once by a slide change, or in one of the room's turns. */
  atOnce = [];
  batched = [];
  /** The code of the socket close that was not asked for from here. */
  closedWith = null;
  timers = [];
  openedAt = 0;

  connect(code) {
    this.socket = new WebSocket(`${socketBase}/ws/${code}/audience`, {
      origin,
      perMessageDeflate: !args['no-deflate'],
    });
    this.socket.on('open', () => {
      this.open = true;
      this.openedAt = now();
      this.socket.send(JSON.stringify({ type: 'hello', participantId: this.pid }));
      this.timers.push(setInterval(() => this.send(PING), PING_EVERY_MS));
    });
    this.socket.on('message', (data, isBinary) => {
      if (isBinary) this.binary(data);
      else this.text(data);
    });
    this.socket.on('error', () => (measures.errors += 1));
    this.socket.on('close', (status) => {
      this.open = false;
      this.quiet();
      if (this.waiting) clearTimeout(this.waiting.timer);
      this.waiting = null;
      if (closing) return;
      this.closedWith = status;
      measures.closed[status] = (measures.closed[status] ?? 0) + 1;
    });
  }

  send(text) {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(text);
  }

  react() {
    const message = JSON.stringify({ type: 'react', kind: 'clap', count: 1 });
    this.timers.push(
      setTimeout(() => {
        this.timers.push(setInterval(() => this.send(message), reactEveryMs));
      }, Math.random() * reactEveryMs),
    );
  }

  /** Ends pings and reactions; an image still expected is left to arrive. */
  quiet() {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
  }

  text(data) {
    measures.textBytes += data.length;
    const message = JSON.parse(data.toString());
    if (message.type === 'pong') return;
    if (measuring) {
      const at = now();
      this.texts.push(at);
      this.all.push(at);
      const moved = message.type === 'delta' && message.patch.slide !== undefined;
      (moved ? this.atOnce : this.batched).push(at);
    }
    if (message.type === 'snapshot') {
      this.joined = true;
      this.announced = message.images === 'ws';
      this.apply(message.state);
    } else if (message.type === 'delta') {
      this.apply(message.patch);
    }
  }

  binary(data) {
    measures.frames += 1;
    measures.frameBytes += data.length;
    if (measuring) this.all.push(now());
    const hash = data.subarray(0, 16).toString('hex');
    this.cache.add(hash);
    if (this.waiting?.hash === hash) {
      clearTimeout(this.waiting.timer);
      this.waiting.done();
      this.waiting = null;
    }
  }

  apply(patch) {
    if (patch.deckId) this.deckId = patch.deckId;
    if (patch.slides) this.hashes = new Map();
    for (const slide of [...(patch.slides ?? []), ...(patch.slidesAppend ?? [])]) {
      this.hashes.set(slide.n, slide.h1280);
    }
    if (patch.slide === undefined || patch.slide === this.slide) return;

    const first = this.slide === 0;
    this.slide = patch.slide;
    const asked = askedAt.get(this.slide);
    if (!first && asked !== undefined) measures.latency.push(now() - asked);
    const since = first ? this.openedAt : asked;
    const times = first ? measures.joinImage : measures.image;
    this.wantImage(this.hashes.get(this.slide), () => {
      if (since !== undefined) times.push(now() - since);
    });
  }

  wantImage(hash, done) {
    if (this.waiting) {
      // The presenter moved on: this one is no longer wanted.
      clearTimeout(this.waiting.timer);
      this.waiting = null;
    }
    if (!hash) return;
    if (this.cache.has(hash)) return done();
    if (args.images === 'ws' && this.announced) {
      const timer = setTimeout(() => {
        this.waiting = null;
        measures.fallbacks += 1;
        void this.fetchImage(hash, done);
      }, IMAGE_WAIT_MS);
      this.waiting = { hash, done, timer };
    } else {
      void this.fetchImage(hash, done);
    }
  }

  async fetchImage(hash, done) {
    measures.httpRequests += 1;
    try {
      const response = await fetch(`${base}/img/${this.deckId}/${hash}`, { signal: abort.signal });
      const body = await response.arrayBuffer();
      if (!response.ok) throw new Error(`image answered ${response.status}`);
      measures.httpBytes += body.byteLength;
      this.cache.add(hash);
      done();
    } catch {
      if (!abort.signal.aborted) measures.httpFailures += 1;
    }
  }
}

/** The most arrivals of one phone inside any window of a second. */
function mostPerSecond(times) {
  let start = 0;
  let most = 0;
  for (let end = 0; end < times.length; end += 1) {
    while (times[end] - times[start] >= 1000) start += 1;
    most = Math.max(most, end - start + 1);
  }
  return most;
}

/** How the messages of each phone split between slide changes and the room's turns. */
function composition(phones) {
  const most = (pick) => Math.max(0, ...phones.map((p) => mostPerSecond(pick(p))));
  const gaps = phones.flatMap((p) => p.batched.slice(1).map((at, i) => at - p.batched[i]));
  // How long five batches in a row took. A little under a second is the spread of arrival times.
  const fives = phones.flatMap((p) => p.batched.slice(4).map((at, i) => at - p.batched[i]));
  const under = fives.filter((span) => span < 1000).length;
  return {
    messages: most((p) => p.texts),
    batches: most((p) => p.batched),
    slideChanges: most((p) => p.atOnce),
    withImageFrames: most((p) => p.all),
    phonesWithOverFourBatches: phones.filter((p) => mostPerSecond(p.batched) > 4).length,
    batchGapMs: { ...spread(gaps), p1: percentile(gaps, 0.01) },
    fiveBatchesMs: { min: percentile(fives, 0), p1: percentile(fives, 0.01) },
    fiveInASecondPct: fives.length ? Math.round((under / fives.length) * 1000) / 10 : 0,
  };
}

function percentile(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  const value = sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)];
  return value === undefined ? null : Math.round(value);
}

function spread(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q) => {
    const value = sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)];
    return value === undefined ? null : Math.round(value);
  };
  return { count: sorted.length, p50: at(0.5), p95: at(0.95), max: at(1) };
}

// ------------------------------------------------------------ run

const room = args['dev-room'] ? await createDevRoom() : null;
const code = room?.code ?? args.code;
const remoteUrl = args['remote-url'] ?? room?.remoteUrl;
const remote = remoteUrl
  ? await pairedSocket(code, 'remote', new URL(remoteUrl).hash.slice(1))
  : null;
const screen = room ? await pairedSocket(code, 'screen', room.screenPin) : null;
/** Arrival times while measuring, for the two paired clients. */
const paired = { remote: [], screen: [] };
for (const [kind, socket] of [
  ['remote', remote],
  ['screen', screen],
]) {
  socket?.on('message', () => measuring && paired[kind].push(now()));
}
if (!remote) console.error('No --remote-url: the slides are not driven from here.');

const lag = monitorEventLoopDelay({ resolution: 10 });
const phones = Array.from({ length: connections }, () => new Phone());
for (const [i, phone] of phones.entries()) {
  setTimeout(() => phone.connect(code), (i * RAMP_MS) / connections);
}
const deadline = now() + JOIN_TIMEOUT_MS;
await sleep(RAMP_MS);
const settled = () => phones.every((p) => p.joined || (p.socket && p.socket.readyState > 1));
while (!settled() && now() < deadline) await sleep(100);
// Lets the first images arrive before the clock starts.
await sleep(IMAGE_WAIT_MS + 500);

/** Over the capacity: one more phone, after the room is full, must be turned away too. */
let lateComer = null;
if (connections > capacity) {
  const late = new Phone();
  late.connect(code);
  const giveUp = now() + JOIN_TIMEOUT_MS;
  while (late.closedWith === null && now() < giveUp) await sleep(50);
  lateComer = late.closedWith;
  // It is counted on its own, not among the phones of the run.
  if (lateComer !== null) measures.closed[lateComer] -= 1;
  else late.socket.terminate();
}

if (args.react) for (const phone of phones) if (phone.open) phone.react();
measuring = true;
lag.enable();
const cpu = process.cpuUsage();
const started = now();
const changes = remote && navEveryMs ? Math.floor((seconds * 1000) / navEveryMs) : 0;
for (let i = 0; i < changes; i += 1) {
  // On a fixed schedule, so that a busy moment does not shift the later changes.
  await sleep(Math.max(0, started + i * navEveryMs - now()));
  askedAt.set(i + 2, now());
  remote.send(JSON.stringify({ type: 'nav', dir: 'next' }));
}
await sleep(Math.max(0, started + seconds * 1000 - now()));
// Time for the last change to reach everyone, fallback included.
for (const phone of phones) phone.quiet();
await sleep(IMAGE_WAIT_MS + 500);
measuring = false;
lag.disable();
const used = process.cpuUsage(cpu);
const elapsed = now() - started;

const wireBytes = phones.reduce((sum, p) => sum + (p.socket?._socket?.bytesRead ?? 0), 0);
const joined = phones.filter((p) => p.joined).length;
const stillOpen = phones.filter((p) => p.joined && p.open).length;
const onLastSlide = phones.filter((p) => p.open && p.slide === changes + 1).length;
const expected = Math.min(connections, capacity);
const turnedAway = measures.closed[ROOM_FULL] ?? 0;
const passed =
  stillOpen === expected &&
  turnedAway === connections - expected &&
  (lateComer === null || lateComer === ROOM_FULL) &&
  (!room || onLastSlide === stillOpen);
const compression = phones.some((p) => p.socket?.extensions.includes('permessage-deflate'));
const announced = phones.some((p) => p.announced);

closing = true;
abort.abort();
for (const socket of [...phones.map((p) => p.socket), remote, screen]) socket?.terminate();

const result = {
  images: args.images,
  announced,
  react: args.react,
  reactEveryMs: args.react ? reactEveryMs : null,
  navEveryMs,
  seconds,
  connections: { asked: connections, joined, openAtEnd: stillOpen, errors: measures.errors },
  closedByCode: measures.closed,
  lateComerClosedWith: lateComer,
  passed,
  slideChanges: changes,
  onLastSlide,
  slideLatencyMs: spread(measures.latency),
  imageReadyMs: spread(measures.image),
  joinImageMs: spread(measures.joinImage),
  outputsPerSecondMax: composition(phones),
  pairedPerSecondMax: {
    remote: mostPerSecond(paired.remote),
    screen: mostPerSecond(paired.screen),
  },
  http: {
    imageRequests: measures.httpRequests,
    failed: measures.httpFailures,
    fallbacks: measures.fallbacks,
    bytes: measures.httpBytes,
  },
  webSocket: {
    imageFrames: measures.frames,
    imageFrameBytes: measures.frameBytes,
    textBytes: measures.textBytes,
    wireBytesReceived: wireBytes,
    compression,
  },
  generator: {
    cpuPct: Math.round((used.user + used.system) / (elapsed * 10)),
    eventLoopDelayP99Ms: Math.round(lag.percentile(99) / 1e6),
    eventLoopDelayMaxMs: Math.round(lag.max / 1e6),
  },
};

function report(r) {
  const mb = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;
  const times = (t) => `p50 ${t.p50} ms, p95 ${t.p95} ms, max ${t.max} ms (${t.count} samples)`;
  const closed = Object.entries(r.closedByCode)
    .map(([status, n]) => `${n}× ${status}`)
    .join(', ');
  const c = r.connections;
  return [
    `images       ${r.images} (room ${r.announced ? 'announced' : 'did not announce'} them over WebSocket)`,
    `connections  ${c.joined}/${c.asked} joined, ${c.openAtEnd} open at the end, ${c.errors} errors, closed: ${closed || 'none'}`,
    ...(r.lateComerClosedWith === null
      ? []
      : [`late phone   one more after the room filled was closed with ${r.lateComerClosedWith}`]),
    `slides       ${r.slideChanges} changes in ${r.seconds} s, ${r.onLastSlide} phones on the last one${r.react ? `, a reaction every ${r.reactEveryMs} ms per phone` : ''}`,
    `slide        ${times(r.slideLatencyMs)}`,
    `image ready  ${times(r.imageReadyMs)}`,
    `on joining   ${times(r.joinImageMs)}`,
    `per second   at most ${r.outputsPerSecondMax.messages} messages per phone (batches: ${r.outputsPerSecondMax.batches}, slide changes: ${r.outputsPerSecondMax.slideChanges}), ${r.outputsPerSecondMax.withImageFrames} with image frames`,
    `batches      ${r.outputsPerSecondMax.phonesWithOverFourBatches} phones ever had more than 4 in a second; gap between two: p1 ${r.outputsPerSecondMax.batchGapMs.p1} ms, p50 ${r.outputsPerSecondMax.batchGapMs.p50} ms; five in a row: min ${r.outputsPerSecondMax.fiveBatchesMs.min} ms, under 1 s in ${r.outputsPerSecondMax.fiveInASecondPct}%`,
    `paired       at most ${r.pairedPerSecondMax.screen} messages a second to the screen, ${r.pairedPerSecondMax.remote} to the remote`,
    `HTTP images  ${r.http.imageRequests} requests (${r.http.fallbacks} after waiting, ${r.http.failed} failed), ${mb(r.http.bytes)}`,
    `WebSocket    ${r.webSocket.imageFrames} image frames ${mb(r.webSocket.imageFrameBytes)}, text ${mb(r.webSocket.textBytes)}, ${mb(r.webSocket.wireBytesReceived)} on the wire, compression ${r.webSocket.compression ? 'on' : 'off'}`,
    `generator    ${r.generator.cpuPct}% of a core, event loop delay p99 ${r.generator.eventLoopDelayP99Ms} ms, max ${r.generator.eventLoopDelayMaxMs} ms`,
  ].join('\n');
}

console.log(args.json ? JSON.stringify(result) : report(result));
process.exit(passed ? 0 : 1);
