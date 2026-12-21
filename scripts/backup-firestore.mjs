// Copies every Firestore collection to local JSON files. Firestore's free plan has no backups.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { openTarget, run, UsageError } from './lib/target.mjs';

const HELP = `Usage: node scripts/backup-firestore.mjs [options]

Exports every collection to one JSON file each, with the typed fields of the Firestore REST API,
so nothing is lost in translation. Slide images and live rooms are not in Firestore and are not
copied.

THE FILES HOLD PERSONAL DATA (account ids, invite hashes, presentations, notes, reports). Keep
them private, out of version control, and delete them when they are no longer needed.

Options
  --out <directory>       Where to write (default: data/backup-<time>); must be new or empty,
                          and ignored by git when inside this repository
  --project <id>          Firebase project (required outside the emulator)
  --confirm <id>          Confirm a real project without the prompt
  -h, --help              Show this help

Environment
  GOOGLE_APPLICATION_CREDENTIALS  Path of the service account key file (real projects)
  FIRESTORE_EMULATOR_HOST         Talk to the emulator instead (demo- projects only)`;

/** By collection id, which also reaches the subcollections (`private`, `report`). */
const COLLECTIONS = [
  'users',
  'invites',
  'config',
  'decks',
  'private',
  'rooms',
  'report',
  'abuseReports',
  'pendingPurges',
];

const root = fileURLToPath(new URL('..', import.meta.url));

/** Personal data must not be one `git add` away from being published. */
function refuseTracked(directory) {
  const inside = relative(root, directory);
  if (inside === '..' || inside.startsWith(`..${sep}`)) return;
  try {
    execFileSync('git', ['-C', root, 'check-ignore', '-q', join(directory, 'users.json')]);
  } catch {
    throw new UsageError(
      'That directory is inside the repository and not ignored by git. Use data/ or a path outside.',
    );
  }
}

await run(async () => {
  const { values } = parseArgs({
    options: {
      out: { type: 'string' },
      project: { type: 'string' },
      confirm: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) return console.log(HELP);

  const time = new Date().toISOString();
  const directory = resolve(
    values.out ?? join(root, 'data', `backup-${time.replaceAll(/[:.]/g, '-')}`),
  );
  refuseTracked(directory);
  if (existsSync(directory) && readdirSync(directory).length) {
    throw new UsageError('The output directory is not empty.');
  }

  const { db } = await openTarget(values);
  console.error('The files will hold personal data: keep them private and out of version control.');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const write = (name, value) =>
    writeFileSync(join(directory, name), `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });

  const counts = {};
  for (const collection of COLLECTIONS) {
    const documents = await db.all(collection);
    counts[collection] = documents.length;
    write(
      `${collection}.json`,
      documents.map(({ path, fields }) => ({ path, fields })),
    );
    console.log(`${collection}: ${documents.length}`);
  }
  write('manifest.json', { project: db.project, time, documents: counts });
  console.log(`Written to ${directory}`);
});
