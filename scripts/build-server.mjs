// Prepares `dist/server`, what the container of `deploy/Dockerfile` runs. Run `pnpm build` first.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildServer } from './lib/build-server.mjs';

const out = join(fileURLToPath(new URL('..', import.meta.url)), 'dist/server');
buildServer(out, { secrets: ['FIREBASE_SERVICE_ACCOUNT'] });
console.log(`Wrote ${out}`);
