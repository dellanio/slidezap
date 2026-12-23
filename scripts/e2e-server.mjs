// Runs the built site and the Worker for the browser tests, with empty storage every time.
// `E2E_SERVER=workerd` runs them as on a server of your own (docs/SELF-HOSTING.md), with the slide
// images in a bucket. workerd does not let a Worker reach private addresses, the emulators' among
// them, so it goes through one reserved for documentation. The machine needs it first:
// `sudo ip addr add 203.0.113.1/32 dev lo`.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serveBucket } from './lib/bucket.mjs';
import { buildServer } from './lib/build-server.mjs';

const port = process.env.E2E_PORT ?? '8790';
const directory = mkdtempSync(join(tmpdir(), 'slidezap-e2e-'));
const state = join(directory, 'state');
const vars = {
  FIREBASE_PROJECT_ID: 'demo-slidezap',
  APP_ORIGIN: `http://localhost:${port}`,
  FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080',
  FIREBASE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099',
};

const OWN_ADDRESS = '203.0.113.1';

/** Listens on `OWN_ADDRESS` for what is at `target`, and gives the new address. */
async function reachable(target) {
  const [host, port] = target.split(':');
  const server = createServer((client) => {
    const upstream = connect(Number(port), host);
    client.pipe(upstream).pipe(client);
    client.on('error', () => upstream.destroy());
    upstream.on('error', () => client.destroy());
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject).listen(Number(port), OWN_ADDRESS, resolve);
  });
  return `${OWN_ADDRESS}:${port}`;
}

async function command() {
  if (process.env.E2E_SERVER !== 'workerd') {
    return [
      'wrangler',
      'dev',
      '--port',
      port,
      '--persist-to',
      state,
      '--show-interactive-dev-session=false',
      ...Object.entries(vars).flatMap(([key, value]) => ['--var', `${key}:${value}`]),
    ];
  }
  for (const name of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) {
    vars[name] = await reachable(vars[name]);
  }
  vars.IMAGE_BUCKET_KEY_ID = 'test';
  vars.IMAGE_BUCKET_SECRET = 'test';
  vars.IMAGE_BUCKET_URL = await serveBucket(OWN_ADDRESS, vars.IMAGE_BUCKET_SECRET);
  const app = join(directory, 'app');
  buildServer(app, { vars });
  return ['workerd', 'serve', '--experimental', app, `-s=http=*:${port}`, `--data-dir=${state}`];
}

const child = spawn('pnpm', ['exec', ...(await command())], {
  cwd: new URL('../apps/realtime/', import.meta.url),
  stdio: 'inherit',
});

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code) => {
  rmSync(directory, { recursive: true, force: true });
  process.exit(code ?? 0);
});
