import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { unstable_dev, type Unstable_DevWorker } from 'wrangler';

const project = 'demo-slidezap';
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
const root = fileURLToPath(new URL('../../..', import.meta.url));
const temporary = mkdtempSync(join(tmpdir(), 'slidezap-scripts-'));

let worker: Unstable_DevWorker;
let origin: string;

/** A new isolate, with nothing of the switches or of the quota cached. */
async function startWorker(): Promise<void> {
  await worker?.stop();
  worker = await unstable_dev(fileURLToPath(new URL('../src/index.ts', import.meta.url)), {
    config: fileURLToPath(new URL('../wrangler.jsonc', import.meta.url)),
    ip: '127.0.0.1',
    port: 0,
    inspectorPort: 0,
    persist: false,
    logLevel: 'error',
    vars: {
      FIREBASE_PROJECT_ID: project,
      APP_ORIGIN: 'http://localhost:8787',
      FIRESTORE_EMULATOR_HOST: firestoreHost,
      FIREBASE_AUTH_EMULATOR_HOST: authHost,
    },
    experimental: { disableExperimentalWarning: true },
  });
  origin = `http://127.0.0.1:${worker.port}`;
}

beforeAll(async () => {
  const url = `http://${firestoreHost}/emulator/v1/projects/${project}`;
  await fetch(`${url}/databases/(default)/documents`, { method: 'DELETE' });
  await startWorker();
});

afterAll(async () => {
  await worker?.stop();
  rmSync(temporary, { recursive: true, force: true });
});

interface Output {
  code: number;
  out: string;
  err: string;
}

function script(
  name: string,
  args: string[],
  env: Record<string, string | undefined> = {},
): Promise<Output> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [join(root, 'scripts', name), ...args],
      {
        env: {
          ...process.env,
          FIRESTORE_EMULATOR_HOST: firestoreHost,
          APP_ORIGIN: origin,
          ...env,
        },
      },
      (error, out, err) => resolve({ code: Number(error?.code ?? 0), out, err }),
    );
  });
}

/** A command that must succeed; its output. */
async function admin(...args: string[]): Promise<string> {
  const { code, out, err } = await script('admin.mjs', args);
  expect([args, code, err]).toEqual([args, 0, '']);
  return out;
}

async function read(path: string): Promise<Record<string, unknown> | null> {
  const response = await fetch(
    `http://${firestoreHost}/v1/projects/${project}/databases/(default)/documents/${path}`,
    { headers: { authorization: 'Bearer owner' } },
  );
  if (response.status === 404) return null;
  type Value = Record<string, unknown>;
  const { fields = {} } = (await response.json()) as { fields?: Record<string, Value> };
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [key, Object.values(value)[0]]),
  );
}

interface User {
  uid: string;
  email: string;
  token: string;
}

async function signUp(): Promise<User> {
  const email = `script-${randomUUID()}@example.com`;
  const base = `http://${authHost}/identitytoolkit.googleapis.com/v1`;
  const post = async (path: string, body: object, headers: Record<string, string> = {}) => {
    const response = await fetch(`${base}/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    return (await response.json()) as { localId: string; idToken: string };
  };
  const credentials = { email, password: 'correct-horse-battery', returnSecureToken: true };
  const { localId } = await post('accounts:signUp?key=demo-key', credentials);
  await post(
    `projects/${project}/accounts:update`,
    { localId, emailVerified: true },
    { authorization: 'Bearer owner' },
  );
  const { idToken } = await post('accounts:signInWithPassword?key=demo-key', credentials);
  return { uid: localId, email, token: idToken };
}

async function api<T>(user: User | null, method: string, path: string, body?: unknown) {
  const response = await fetch(`${origin}${path}`, {
    method,
    headers: {
      ...(user && { authorization: `Bearer ${user.token}` }),
      ...(body !== undefined && { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : null) as T };
}

/** An account with a talk on air. */
async function onStage() {
  const user = await signUp();
  await admin('invite', user.email);
  expect((await api(user, 'GET', '/api/me')).status).toBe(200);
  const created = await api<{ deck: { id: string } }>(user, 'POST', '/api/decks', {
    title: 'Talk',
    slideCount: 1,
  });
  expect([created.status, created.body]).toEqual([201, expect.anything()]);
  const deckId = created.body.deck.id;
  for (const size of [1280, 1920]) {
    const data = new TextEncoder().encode(`RIFF0000WEBP${deckId}${size}`);
    const sent = await fetch(`${origin}/api/decks/${deckId}/slides/1/${size}`, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${user.token}`,
        'content-type': 'image/webp',
        'x-content-sha256': createHash('sha256').update(data).digest('hex'),
      },
      body: data,
    });
    expect(sent.status).toBe(200);
    await sent.body?.cancel();
  }
  const slides = [{ n: 1, title: 'One', w: 16, h: 9 }];
  expect((await api(user, 'POST', `/api/decks/${deckId}/finish`, { slides })).status).toBe(200);
  const room = await api<{ id: string; code: string }>(user, 'POST', '/api/rooms', { deckId });
  expect(room.status).toBe(201);
  return { user, room: room.body, deckId };
}

const onAir = async (code: string) => (await api(null, 'GET', `/api/j/${code}/state`)).status;

const imageState = async (deckId: string) => (await read(`decks/${deckId}`))?.['imagesState'];

describe('admin.mjs', () => {
  it('invites by hash, admits the address and withdraws', async () => {
    const user = await signUp();
    const spelled = `  ${user.email.toUpperCase()} `;
    const hash = createHash('sha256').update(user.email).digest('hex');

    expect(await admin('invite', spelled)).toBe('Invited.\n');
    expect(await admin('invite', user.email)).toBe('Already invited.\n');
    expect(await read(`invites/${hash}`)).toMatchObject({ usedBy: null });
    expect((await api(user, 'GET', '/api/me')).body).toMatchObject({ status: 'active' });

    const list = await admin('invites');
    expect(list).toContain(`${hash.slice(0, 12)}  `);
    expect(list).toContain(`used by ${user.uid}`);
    expect(list).not.toContain(user.email);

    expect(await admin('uninvite', user.email)).toContain('still exists');
    expect(await read(`invites/${hash}`)).toBeNull();
    expect(await admin('uninvite', user.email)).toContain('no invite');
  });

  it('sets the switches the Worker reads', async () => {
    await admin('rooms', 'closed');
    await admin('uploads', 'closed');
    await admin('signup', 'open');
    expect(await admin('switches')).toBe('signup: open\nrooms: closed\nuploads: closed\n');
    await startWorker();
    expect((await api(null, 'GET', '/api/config')).body).toEqual({
      signupMode: 'open',
      signupCheck: null,
      roomsOpen: false,
      uploadsOpen: false,
    });
    await admin('rooms', 'open');
    await admin('uploads', 'open');
    await admin('signup', 'invite');
    expect(await admin('switches')).toBe('signup: invite\nrooms: open\nuploads: open\n');
    // The Worker still holds the closed switches: the next tests need a fresh one.
    await startWorker();
  });

  it('lists reports safely, blocks the account, takes its talk down and unblocks', async () => {
    const { user, room, deckId } = await onStage();
    // One that is in no talk: blocking reaches it all the same.
    const spare = await api<{ deck: { id: string } }>(user, 'POST', '/api/decks', {
      title: 'Spare',
      slideCount: 1,
    });
    const spareId = spare.body.deck.id;
    const details = 'fake page\u001b[2J‮\nsecond line';
    const flagged = await api(null, 'POST', `/api/j/${room.code}/flag`, {
      reason: 'phishing',
      details,
    });
    expect(flagged.status).toBe(204);

    const reports = await admin('reports');
    expect(reports).toContain(`room ${room.id}  code ${room.code}  account ${user.uid}`);
    expect(reports).toContain('details: fake page [2J  second line');
    expect(reports).not.toContain('\u001b');
    expect(reports).toContain('1 report(s).');
    expect(await onAir(room.code)).toBe(200);

    const blocked = await admin('block', user.uid);
    expect(blocked).toContain('Account blocked.');
    expect(blocked).toContain(`Taken off the air: room ${room.id}. Slide images erased.`);
    expect(blocked).toContain(`Slide images erased: presentation ${spareId}`);
    expect(blocked).not.toContain(`presentation ${deckId}`);
    expect(blocked).toContain('may remain');
    expect(await imageState(deckId)).toBe('purged');
    expect(await imageState(spareId)).toBe('purged');
    expect(await onAir(room.code)).toBe(410);
    expect((await api(user, 'GET', '/api/me')).body).toMatchObject({ status: 'blocked' });
    expect(await read(`rooms/${room.id}`)).toMatchObject({ status: 'ended' });
    expect(await admin('reports')).toBe('0 report(s).\n');
    expect(await admin('reports', '--all')).toContain('blocked  phishing');

    expect(await admin('unblock', user.uid)).toBe('Block lifted.\n');
    expect((await api(user, 'GET', '/api/me')).body).toMatchObject({ status: 'active' });
    expect(await admin('unblock', user.uid)).toContain('not blocked');
  });

  it('takes one talk down and dismisses a report', async () => {
    const { user, room } = await onStage();
    await api(null, 'POST', `/api/j/${room.code}/flag`, { reason: 'copyright' });
    const reportId = /^(\S+) /.exec(await admin('reports'))?.[1] as string;

    expect(await admin('dismiss', reportId)).toBe('Report dismissed.\n');
    expect(await admin('reports')).toBe('0 report(s).\n');
    expect(await admin('takedown', room.id)).toBe(
      'The talk is off the air.\n' +
        'Slide images erased. Copies of images already in caches may remain for up to a year.\n',
    );
    expect(await onAir(room.code)).toBe(410);
    expect((await api(user, 'GET', '/api/me')).body).toMatchObject({
      status: 'active',
      usage: { liveRoomId: null },
    });
  });

  it('says so when the talks of a blocked account could not be taken down', async () => {
    const { user, room, deckId } = await onStage();
    const { code, err } = await script('admin.mjs', ['block', user.uid], { APP_ORIGIN: '' });
    expect(code).toBe(1);
    expect(err).toContain(`Still on air: room ${room.id}`);
    expect(err).toContain(`Images still served: presentation ${deckId}`);
    expect(await imageState(deckId)).toBe('ready');
    expect((await api(user, 'GET', '/api/me')).body).toMatchObject({ status: 'blocked' });
    expect(await admin('block', user.uid)).toContain(`Taken off the air: room ${room.id}`);
  });

  it('refuses bad input and unknown ids', async () => {
    for (const [args, expected] of [
      [['invite', 'not-an-address'], 2],
      [['signup', 'maybe'], 2],
      [['block', 'a/../b'], 2],
      [['nope'], 2],
      [['toString'], 2],
      [['block', 'nobody'], 1],
      [['dismiss', 'nothing'], 1],
      [['takedown', 'ZZZZnothing'], 1],
    ] as const) {
      const result = await script('admin.mjs', [...args]);
      expect([args, result.code]).toEqual([args, expected]);
    }
    expect((await script('admin.mjs', ['--help'])).out).toContain('Usage:');
  });
});

describe('a real project', () => {
  const marker = 'MARKER-OF-THE-KEY';
  const keyFile = join(temporary, 'key.json');
  const broken = join(temporary, 'broken.json');
  writeFileSync(
    keyFile,
    JSON.stringify({ client_email: 'a@example.com', private_key: marker, project_id: 'real-one' }),
  );
  writeFileSync(broken, `{ "private_key": ${marker}`);
  const real = (args: string[], file = keyFile) =>
    script('admin.mjs', args, {
      FIRESTORE_EMULATOR_HOST: '',
      GOOGLE_APPLICATION_CREDENTIALS: file,
    });

  it('is only reached when named and confirmed, and never prints the key', async () => {
    for (const [args, message, file] of [
      [['invites'], '--project'],
      [['invites', '--project', 'other'], 'another project'],
      [['invites', '--project', 'real-one'], '--confirm real-one'],
      [['invites', '--project', 'real-one', '--confirm', 'yes'], 'Not confirmed'],
      [['invites', '--project', 'real-one', '--confirm', 'real-one'], 'not usable'],
      [['invites', '--project', 'real-one'], 'cannot be read as JSON', broken],
    ] as const) {
      const result = await real([...args], file);
      expect([args, result.code === 0]).toEqual([args, false]);
      expect(result.err).toContain(message);
      expect(result.out + result.err).not.toContain(marker);
    }
  });

  it('refuses a real project while the emulator variable is set', async () => {
    const result = await script('admin.mjs', ['invites', '--project', 'real-one']);
    expect(result.code).toBe(2);
    expect(result.err).toContain('demo-');
  });
});

describe('backup-firestore.mjs', () => {
  it('writes every collection to private files and warns about personal data', async () => {
    const { user, room } = await onStage();
    const out = join(temporary, 'backup');

    const result = await script('backup-firestore.mjs', ['--out', out]);

    expect(result.code).toBe(0);
    expect(result.err).toContain('personal data');
    const load = (name: string) =>
      JSON.parse(readFileSync(join(out, `${name}.json`), 'utf8')) as {
        path: string;
        fields: Record<string, unknown>;
      }[];
    expect(load('users').map((doc) => doc.path)).toContain(`users/${user.uid}`);
    expect(load('rooms').map((doc) => doc.path)).toContain(`rooms/${room.id}`);
    expect(load('users')[0]?.fields).toHaveProperty('status.stringValue');
    for (const name of ['invites', 'config', 'decks', 'private', 'report', 'abuseReports']) {
      expect(existsSync(join(out, `${name}.json`))).toBe(true);
    }
    expect(statSync(join(out, 'users.json')).mode & 0o777).toBe(0o600);
    const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8')) as object;
    expect(manifest).toMatchObject({ project });

    const again = await script('backup-firestore.mjs', ['--out', out]);
    expect(again.code).toBe(2);
    expect(again.err).toContain('not empty');
  });

  it('refuses a directory git would track', async () => {
    const out = join(root, 'exported-data');
    const result = await script('backup-firestore.mjs', ['--out', out]);
    expect(result.code).toBe(2);
    expect(result.err).toContain('ignored by git');
    expect(existsSync(out)).toBe(false);
  });
});
