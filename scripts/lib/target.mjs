// Which project a script acts on, and the confirmation a real one asks for.
import { createInterface } from 'node:readline/promises';
import { connect, readServiceAccount } from './firestore.mjs';

export class UsageError extends Error {}

async function ask(question) {
  const terminal = createInterface({ input: process.stdin, output: process.stderr });
  try {
    return (await terminal.question(question)).trim();
  } finally {
    terminal.close();
  }
}

/**
 * With `FIRESTORE_EMULATOR_HOST` set, the emulator and a demo project. Otherwise a real project,
 * which has to be named with `--project` and confirmed.
 */
export async function openTarget({ project, confirm }) {
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  if (emulatorHost) {
    const name = project ?? 'demo-slidezap';
    if (!name.startsWith('demo-')) {
      throw new UsageError(
        'FIRESTORE_EMULATOR_HOST is set, so only demo- projects are accepted. Unset it to reach a real project.',
      );
    }
    return { db: await connect({ project: name, emulatorHost }), account: null, emulator: true };
  }

  if (!project) throw new UsageError('A real project has to be named: --project <project-id>');
  const account = readServiceAccount(process.env.GOOGLE_APPLICATION_CREDENTIALS);
  if (account.project_id !== project) {
    throw new UsageError('The service account key belongs to another project than --project.');
  }
  let typed = confirm;
  if (typed === undefined && process.stdin.isTTY) {
    typed = await ask(`This reaches the real project "${project}". Type its id to go on: `);
  }
  if (typed !== project) {
    throw new UsageError(`Not confirmed. To run without a prompt, add --confirm ${project}`);
  }
  return { db: await connect({ project, account }), account, emulator: false };
}

/** Runs a script body and turns failures into one line, with no stack and no secrets. */
export async function run(main) {
  try {
    await main();
  } catch (error) {
    const usage = error instanceof UsageError || error?.code?.startsWith?.('ERR_PARSE_ARGS');
    console.error(error.message);
    if (usage) console.error('See --help.');
    process.exitCode = usage ? 2 : 1;
  }
}
