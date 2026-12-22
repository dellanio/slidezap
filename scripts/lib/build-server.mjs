import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serverConfig } from './server-config.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const realtime = join(root, 'apps/realtime');
const site = join(root, 'apps/web/build');

/** Puts the Worker, the built site and the configuration in `out`, ready for `workerd serve`. */
export function buildServer(out, options) {
  if (!existsSync(join(site, '_headers'))) {
    throw new Error('Missing apps/web/build: run `pnpm build` first.');
  }
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const { status } = spawnSync(
    'pnpm',
    ['exec', 'wrangler', 'deploy', '--dry-run', '--outdir', out],
    { cwd: realtime, stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' },
  );
  if (status !== 0) throw new Error('The Worker could not be bundled.');
  for (const file of ['README.md', 'index.js.map']) rmSync(join(out, file), { force: true });
  cpSync(site, join(out, 'site'), { recursive: true });
  const source = readFileSync(join(realtime, 'wrangler.jsonc'), 'utf8');
  writeFileSync(join(out, 'wrangler.json'), JSON.stringify(serverConfig(source, options), null, 2));
}
