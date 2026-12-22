// Administration of a SlideZap installation: invites, switches, blocks and abuse reports.
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { loadJose } from './lib/firestore.mjs';
import { operatorToken } from './lib/operator.mjs';
import { openTarget, run, UsageError } from './lib/target.mjs';

const HELP = `Usage: node scripts/admin.mjs <command> [options]

Invites and switches
  invite <email>          Let this address create an account
  uninvite <email>        Withdraw an invite (an account already created stays)
  invites                 List invites; addresses are stored only as hashes
  signup open|invite      Open sign-up to anyone, or ask for an invite
  rooms open|closed       Allow or stop the opening of new rooms
  uploads open|closed     Allow or stop uploads
  switches                Show the three switches

Moderation
  reports [--all]         Abuse reports waiting (or all), oldest first
  dismiss <report-id>     Mark a report as looked at and leave the talk up
  takedown <room-id>      Take one talk off the air and erase its slide images
  block <uid>             Block an account, take its talks off the air and erase the slide
                          images of all its presentations
  unblock <uid>           Lift the block (erased images come back only by sending the PDF again)

Options
  --project <id>          Firebase project (required outside the emulator)
  --confirm <id>          Confirm a real project without the prompt
  -h, --help              Show this help

Environment
  GOOGLE_APPLICATION_CREDENTIALS  Path of the service account key file (real projects). For
                                  takedown and block it must be the key the Worker holds.
  APP_ORIGIN                      Address of the site, such as https://example.com; needed by
                                  takedown, and by block when the account has talks or slide
                                  images to remove
  FIRESTORE_EMULATOR_HOST         Talk to the emulator instead (demo- projects only)

The Worker reads the switches at most once a minute.`;

const ID = /^[A-Za-z0-9_-]{1,128}$/;
/** Characters that could drive the terminal or reorder what it shows. */
const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

const printable = (value) => String(value ?? '').replace(UNPRINTABLE, ' ');
const date = (value) => (value instanceof Date ? value.toISOString() : '-');

function id(value, what) {
  if (!ID.test(value ?? '')) throw new UsageError(`Missing or malformed ${what}.`);
  return value;
}

function oneOf(value, choices) {
  if (!choices.includes(value)) throw new UsageError(`Expected ${choices.join(' or ')}.`);
  return value;
}

function invitePath(email) {
  const address = (email ?? '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+$/.test(address)) throw new UsageError('Missing or malformed e-mail.');
  return `invites/${createHash('sha256').update(address).digest('hex')}`;
}

async function invite({ db }, [email]) {
  const path = invitePath(email);
  if (await db.create(path, { createdAt: new Date(), usedBy: null, usedAt: null })) {
    console.log('Invited.');
  } else {
    const { data } = await db.get(path);
    console.log(data.usedBy ? `Already used by account ${data.usedBy}.` : 'Already invited.');
  }
}

async function uninvite({ db }, [email]) {
  const path = invitePath(email);
  const found = await db.get(path);
  if (!found) return console.log('There is no invite for this address.');
  await db.delete(path);
  console.log('Invite withdrawn.');
  if (found.data.usedBy) {
    console.log(`Its account ${found.data.usedBy} still exists; use block to stop it.`);
  }
}

async function invites({ db }) {
  const list = await db.query('invites');
  list.sort((a, b) => date(a.data.createdAt).localeCompare(date(b.data.createdAt)));
  for (const { id: hash, data } of list) {
    const used = data.usedBy ? `used by ${data.usedBy} on ${date(data.usedAt)}` : 'not used';
    console.log(`${hash.slice(0, 12)}  ${date(data.createdAt)}  ${used}`);
  }
  console.log(`${list.length} invite(s).`);
}

const setSwitch = (field, value) => async (target) => {
  await target.db.update('config/app', { [field]: value });
  console.log(`${field} is now ${value}.`);
};

async function switches({ db }) {
  const data = (await db.get('config/app'))?.data ?? {};
  console.log(`signup: ${data.signupMode === 'open' ? 'open' : 'invite'}`);
  console.log(`rooms: ${data.roomsOpen === false ? 'closed' : 'open'}`);
  console.log(`uploads: ${data.uploadsOpen === false ? 'closed' : 'open'}`);
}

async function reports({ db }, _args, { all }) {
  const list = await db.query('abuseReports', {
    ...(!all && { field: 'status', value: 'open' }),
    orderBy: 'createdAt',
  });
  for (const { id: reportId, data } of list) {
    console.log(`${reportId}  ${date(data.createdAt)}  ${data.status}  ${data.reason}`);
    console.log(`  room ${data.roomId}  code ${data.code}  account ${data.ownerUid}`);
    if (data.details) console.log(`  details: ${printable(data.details)}`);
  }
  console.log(`${list.length} report(s).`);
}

async function dismiss({ db }, [reportId]) {
  const path = `abuseReports/${id(reportId, 'report id')}`;
  if (!(await db.get(path))) throw new Error('There is no such report.');
  await db.update(path, { status: 'kept' });
  console.log('Report dismissed.');
}

/** What the site did with the slide images, for the operator. */
const IMAGES = {
  erased: 'Slide images erased',
  pending: 'Slide images marked, to be erased by the daily job',
  none: 'No presentation left to erase',
};
const CACHED = 'Copies of images already in caches may remain for up to a year.';

/**
 * Only the Worker reaches the live rooms and the images, so this goes through it, signed by the
 * operator. `target` is `{ roomId }` or `{ deckId }`; answers what happened to the images.
 */
async function workerCall({ account, emulator }, target) {
  const origin = process.env.APP_ORIGIN?.replace(/\/+$/, '');
  if (!origin) throw new UsageError('Set APP_ORIGIN to the address of the site.');
  let token = 'owner';
  if (!emulator) {
    if (!origin.startsWith('https://')) throw new UsageError('APP_ORIGIN must be https.');
    const name = target.roomId ?? `deck:${target.deckId}`;
    token = await operatorToken(await loadJose(), account, origin, name);
  }
  const response = await fetch(`${origin}/api/admin/takedown`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(target),
  }).catch(() => null);
  if (!response) throw new Error('The site cannot be reached.');
  if (!response.ok) {
    const code = (await response.json().catch(() => null))?.error?.code;
    throw new Error(`The site refused the takedown (${code ?? response.status}).`);
  }
  const { images } = await response.json();
  return IMAGES[images] ?? IMAGES.none;
}

async function takedown(target, [roomId]) {
  const images = await workerCall(target, { roomId: id(roomId, 'room id') });
  console.log('The talk is off the air.');
  console.log(`${images}. ${CACHED}`);
}

async function userDoc(db, uid) {
  const found = await db.get(`users/${id(uid, 'account id')}`);
  if (!found) throw new Error('There is no account with that id.');
  return found;
}

async function block(target, [uid]) {
  const { db } = target;
  const { path, data, updateTime } = await userDoc(db, uid);
  // An account being deleted keeps its status; the block is what is left after it.
  const change = data.status === 'deleting' ? { blocked: true } : { status: 'blocked' };
  await db.update(path, { ...change, rev: Number(data.rev ?? 0) + 1 }, { updateTime });
  console.log('Account blocked.');

  const owned = { field: 'ownerUid', value: uid };
  for (const report of await db.query('abuseReports', owned)) {
    if (report.data.status === 'open') await db.update(report.path, { status: 'blocked' });
  }

  const onAir = (await db.query('rooms', owned)).filter(
    ({ data: room }) => room.status === 'live' || room.linksUntil > new Date(),
  );
  let erased = 0;
  let talks = 0;
  for (const room of onAir) {
    try {
      const images = await workerCall(target, { roomId: room.id });
      console.log(`Taken off the air: room ${room.id}. ${images}.`);
      erased += 1;
    } catch (error) {
      talks += 1;
      console.error(`Still on air: room ${room.id}. ${error.message}`);
    }
  }

  // Asked for after the talks, which have already erased the images of their presentations.
  let presentations = 0;
  for (const deck of await db.query('decks', owned)) {
    if (deck.data.imagesState === 'purged') continue;
    try {
      const images = await workerCall(target, { deckId: deck.id });
      console.log(`${images}: presentation ${deck.id}`);
      erased += 1;
    } catch (error) {
      presentations += 1;
      console.error(`Images still served: presentation ${deck.id}. ${error.message}`);
    }
  }
  if (erased) console.log(CACHED);

  if (talks || presentations) {
    throw new Error(
      `${talks} talk(s) still on air and ${presentations} presentation(s) still served. ` +
        'Fix the cause and run block again.',
    );
  }
}

async function unblock({ db }, [uid]) {
  const { path, data, updateTime } = await userDoc(db, uid);
  if (data.status === 'blocked' && !data.createdAt) {
    // Deleted while blocked: only the block is left, and it goes.
    await db.delete(path);
    return console.log('Block lifted. The account had been deleted, so nothing else remains.');
  }
  if (data.status === 'active') return console.log('This account is not blocked.');
  const change = data.status === 'deleting' ? { blocked: false } : { status: 'active' };
  await db.update(path, { ...change, rev: Number(data.rev ?? 0) + 1 }, { updateTime });
  console.log('Block lifted.');
}

const COMMANDS = {
  invite,
  uninvite,
  invites,
  signup: (target, [mode]) => setSwitch('signupMode', oneOf(mode, ['open', 'invite']))(target),
  rooms: (target, [state]) =>
    setSwitch('roomsOpen', oneOf(state, ['open', 'closed']) === 'open')(target),
  uploads: (target, [state]) =>
    setSwitch('uploadsOpen', oneOf(state, ['open', 'closed']) === 'open')(target),
  switches,
  reports,
  dismiss,
  takedown,
  block,
  unblock,
};

await run(async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      project: { type: 'string' },
      confirm: { type: 'string' },
      all: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [name, ...args] = positionals;
  if (values.help) return console.log(HELP);
  if (!name) throw new UsageError(HELP);
  if (!Object.hasOwn(COMMANDS, name)) throw new UsageError(`Unknown command: ${printable(name)}`);
  await COMMANDS[name](await openTarget(values), args, values);
});
