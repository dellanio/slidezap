// `pnpm dev`: Firebase emulators, the Worker and the site, together. Emulators only.
// Ports: WORKER_PORT, WEB_PORT, FIRESTORE_PORT, AUTH_PORT.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const web = join(root, 'apps/web');
const realtime = join(root, 'apps/realtime');
const project = 'demo-slidezap';

const port = (name, fallback) => Number(process.env[name] || fallback);
const ports = {
  worker: port('WORKER_PORT', 8787),
  web: port('WEB_PORT', 5173),
  firestore: port('FIRESTORE_PORT', 8080),
  auth: port('AUTH_PORT', 9099),
};
const firestoreHost = `127.0.0.1:${ports.firestore}`;
const authHost = `127.0.0.1:${ports.auth}`;

/** The Firebase CLI only takes ports from its config, so other ports need a generated copy. */
function firebaseDirectory() {
  const config = JSON.parse(readFileSync(join(root, 'firebase.json'), 'utf8'));
  const { auth, firestore } = config.emulators;
  if (auth.port === ports.auth && firestore.port === ports.firestore) return root;

  auth.port = ports.auth;
  firestore.port = ports.firestore;
  const directory = join(root, '.firebase/dev');
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'firebase.json'), JSON.stringify(config, null, 2));
  for (const file of [config.firestore.rules, config.firestore.indexes]) {
    copyFileSync(join(root, file), join(directory, file));
  }
  return directory;
}

const children = [];
let stoppedAt = 0;

function signalAll(signal) {
  for (const child of children) {
    try {
      // The whole process group: each tool starts processes of its own.
      process.kill(-child.pid, signal);
    } catch {
      // Already gone.
    }
  }
}

function stop(code) {
  if (stoppedAt) {
    // A second Ctrl+C forces it. pnpm may repeat the first one, hence the delay.
    if (Date.now() - stoppedAt > 1000) signalAll('SIGKILL');
    return;
  }
  stoppedAt = Date.now();
  process.exitCode = code;
  signalAll('SIGINT');
  setTimeout(() => signalAll('SIGKILL'), 15_000).unref();
}

function start(name, cwd, command, args, env = {}) {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream }).on('line', (line) => console.log(`[${name}] ${line}`));
  }
  child.on('error', (error) => {
    console.error(`[${name}] could not start: ${error.message}`);
    stop(1);
  });
  child.on('exit', (code) => {
    if (stoppedAt) return;
    console.error(`[${name}] exited with code ${code}; stopping the others`);
    stop(code || 1);
  });
  if (child.pid) children.push(child);
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop(0));

// The Worker's asset directory must exist before the site is ever built.
mkdirSync(join(web, 'build'), { recursive: true });

start('emulators', firebaseDirectory(), join(root, 'node_modules/.bin/firebase'), [
  'emulators:start',
  '--only',
  'auth,firestore',
  '--project',
  project,
]);

const vars = {
  FIREBASE_PROJECT_ID: project,
  // Links and the WebSocket Origin check follow the address the browser is on.
  APP_ORIGIN: process.env.APP_ORIGIN || `http://localhost:${ports.web}`,
  FIRESTORE_EMULATOR_HOST: firestoreHost,
  FIREBASE_AUTH_EMULATOR_HOST: authHost,
};
start(
  'worker',
  realtime,
  join(realtime, 'node_modules/.bin/wrangler'),
  [
    'dev',
    '--port',
    String(ports.worker),
    '--persist-to',
    '.wrangler/state',
    '--show-interactive-dev-session=false',
    ...Object.entries(vars).flatMap(([key, value]) => ['--var', `${key}:${value}`]),
  ],
  { WRANGLER_SEND_METRICS: 'false' },
);

start(
  'web',
  web,
  join(web, 'node_modules/.bin/vite'),
  ['dev', '--port', String(ports.web), '--strictPort'],
  {
    // Where the Vite dev server proxies the Worker routes to.
    DEV_API: `http://localhost:${ports.worker}`,
    PUBLIC_FIREBASE_PROJECT_ID: project,
    PUBLIC_FIREBASE_API_KEY: 'demo-key',
    PUBLIC_FIREBASE_AUTH_DOMAIN: 'localhost',
    PUBLIC_FIREBASE_APP_ID: 'demo-app',
    PUBLIC_FIREBASE_AUTH_EMULATOR: `http://${authHost}`,
  },
);
