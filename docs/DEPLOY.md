# Deploying SlideZap

SlideZap is one Cloudflare Worker (site, API, images and WebSockets) with three Durable Object
classes, plus a Firebase project for sign-in and the database. Both run on their free plans, with
no payment card.

**This guide has not been exercised against a production deployment.** The code is tested against
the Firebase emulators and `wrangler deploy --dry-run`. Treat each step as something to verify,
and expect console screens to have moved.

To run it on a server of your own instead, see [SELF-HOSTING.md](SELF-HOSTING.md).

Below, `<project-id>` is your Firebase project id and `example.com` your domain.

## 0. Before you start

- Node 22.19 or newer and the pnpm version named in `package.json`.
- A Cloudflare account with your domain on it, and a Google account.
- `pnpm install --frozen-lockfile`

The commands run from the repository root. `wrangler` and `firebase` come from the project's
dependencies, so their versions match the ones tested.

## 1. Firebase project

1. Create a project in the Firebase console and stay on the Spark plan, with no billing account.
   The project id must not start with `demo-`, which is reserved for the emulators.
2. **Authentication**
   - Enable the **Email/Password** provider (leave "email link" off).
   - Settings: keep one account per e-mail address, turn **email enumeration protection** on, and
     set a password policy of at least 10 characters, enforced.
   - Add `example.com` to the authorized domains.
3. **Firestore**: create the database as **Standard** edition, in production mode, with the id
   `(default)`. The location cannot be changed later; `southamerica-east1` (São Paulo) suits an
   audience in Brazil.
4. **Web app**: register one in the project settings and keep its `apiKey` and `appId`. In Google
   Cloud, restrict that API key to your site's address (HTTP referrers).

### Google sign-in (optional)

Enable the Google provider (it asks for a support e-mail that users can see), add
`https://example.com/__/auth/handler` to the authorized redirect URIs of the OAuth client it
creates, and build the site with `PUBLIC_GOOGLE_LOGIN=on`.

### The `/__/auth/*` handler

The Worker forwards `/__/auth/*` to `https://<project-id>.firebaseapp.com`, so sign-in happens on
your own domain and keeps working in browsers that block third-party storage. For that, set
`PUBLIC_FIREBASE_AUTH_DOMAIN` to `example.com`, not to the `firebaseapp.com` address.

## 2. Rules and indexes

The rules deny every direct access from browsers; only the Worker reads and writes, through its
service account. The indexes are needed by the listings and by the daily cleanup.

```sh
pnpm exec firebase login
pnpm exec firebase deploy --only firestore:rules,firestore:indexes --project <project-id>
```

Indexes take a few minutes to build. The emulators do not require them, so a missing index only
shows against the real database.

## 3. Service account

1. In Google Cloud **IAM**, create a service account just for the Worker.
2. Grant it **only** `Cloud Datastore User` (`roles/datastore.user`).
3. Create a JSON key and keep it **outside the repository**. The Worker holds it as a secret, and
   the admin scripts read it from your machine.

The account cannot manage Firebase Authentication users, on purpose: when an account is deleted,
the browser removes its own sign-in.

## 4. Configuration

### Worker variables (public)

Edit `vars` in `apps/realtime/wrangler.jsonc`:

| Variable              | Value                                                  |
| --------------------- | ------------------------------------------------------ |
| `FIREBASE_PROJECT_ID` | `<project-id>`                                         |
| `APP_ORIGIN`          | `https://example.com`, exactly, with no trailing slash |

`APP_ORIGIN` builds the links in the QR codes and is the only `Origin` WebSockets accept.

Never set `FIRESTORE_EMULATOR_HOST` or `FIREBASE_AUTH_EMULATOR_HOST` in production: with either
present, the Worker answers `500` to everything.

The rate limiters have `namespace_id`s `1001` to `1003`. They are shared by the whole Cloudflare
account, so change them if another Worker of yours uses the same numbers.

### Domain

Add the domain to `apps/realtime/wrangler.jsonc`:

```jsonc
"routes": [{ "pattern": "example.com", "custom_domain": true }],
```

or add it as a custom domain of the Worker in the Cloudflare dashboard.

### Site build variables (public)

Put them in a `.env` file at the repository root, which git ignores:

```sh
APP_ORIGIN=https://example.com
PUBLIC_FIREBASE_PROJECT_ID=<project-id>
PUBLIC_FIREBASE_API_KEY=<apiKey of the web app>
PUBLIC_FIREBASE_AUTH_DOMAIN=example.com
PUBLIC_FIREBASE_APP_ID=<appId of the web app>
PUBLIC_GOOGLE_LOGIN=off
CONTACT_EMAIL=<address shown on the privacy page>
```

Optional: `PUBLIC_ANALYTICS_ID=<G-…>` counts visits to the public pages
([what it does](SELF-HOSTING.md#2-build-the-image)).

`APP_ORIGIN` is the same value as the Worker's. The canonical addresses, the link previews,
`sitemap.xml` and `llms.txt` are written with it.

A variable left empty falls back to the demo value of the emulators, so check them all. Leave
`CONTACT_EMAIL` empty and the site says the contact is still to be defined: do not open the
service to others like that.

## 5. Deploy

```sh
pnpm build
pnpm --filter @slidezap/realtime exec wrangler login
pnpm --filter @slidezap/realtime exec wrangler deploy --dry-run --outdir "$(mktemp -d)"
pnpm --filter @slidezap/realtime exec wrangler deploy
pnpm --filter @slidezap/realtime exec wrangler secret put FIREBASE_SERVICE_ACCOUNT < /path/to/key.json
```

To check that whoever signs up is a person, set `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET` the same
way: [what they do](SELF-HOSTING.md#check-that-whoever-signs-up-is-a-person-optional). So with
`ALERT_WEBHOOK_URL`, to be [told of many new accounts](SELF-HOSTING.md#many-new-accounts-at-once).

The secret is set once and kept across deploys; until then, routes that need the database answer
`503`. The first deploy creates the Durable Object classes and the daily cron (06:00 UTC).

**Do not deploy during a talk**: every open connection is dropped.

## 6. First invite

Sign-up starts closed. With the key of step 3:

```sh
export GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json
node scripts/admin.mjs invite you@example.com --project <project-id>
```

The script asks you to type the project id before it touches a real project (`--confirm
<project-id>` answers it in advance). Then create the account on the site with that address.
Confirm the e-mail: sending a presentation and opening a room require it.

Check afterwards:

- `https://example.com/api/config` answers
  `{"signupMode":"invite","signupCheck":null,"roomsOpen":true,"uploadsOpen":true}`, with the site key
  in `signupCheck` when the check is on.
- Upload a short PDF, open a room, pair a screen and a remote, and join from a phone.
- The Worker's logs show route patterns, statuses and durations, and nothing personal.

## 7. Administration

`node scripts/admin.mjs --help` lists the commands: invites, open or closed sign-up, the room and
upload switches, abuse reports, blocking an account and taking a talk off the air.

`takedown` and `block` also call the Worker, because only it reaches the live rooms. Set
`APP_ORIGIN=https://example.com` and use the **same key** the Worker holds: it checks the request
against that key.

```sh
export APP_ORIGIN=https://example.com
node scripts/admin.mjs reports --project <project-id>
node scripts/admin.mjs takedown <room-id> --project <project-id>
```

`takedown` ends the talk, removes its links page and erases the slide images of its presentation.
`block` does the same for every talk on air and erases the images of **all** the account's
presentations. Titles, links and notes stay, so if it was a mistake the owner (once unblocked) can
send the PDF again. The command prints what was erased.

Images already copied to caches are not reached: they are served as permanent files and may stay
in the browsers that saw them, and in Cloudflare's cache, for up to a year. To clear Cloudflare's
copies sooner, purge the cache of your domain in the dashboard.

## 8. Backups

The free plan of Firestore has no backups or point-in-time recovery.

```sh
node scripts/backup-firestore.mjs --project <project-id>
```

It writes one JSON file per collection to `data/backup-<time>/`, which git ignores. **The files
hold personal data**: keep them private and delete old ones. Slide images and live rooms are not
in Firestore and are not copied; a presentation whose images are lost is restored by sending its
PDF again. There is no restore script: the files keep the typed fields of the Firestore REST API,
ready to be written back through it.

## 9. Limits of the free plans

Cloudflare's daily counters turn at 00:00 UTC (21:00 in Brasília). The limits below are the ones
the code was designed around. They change: check the vendors' pages.

| Resource                        | Free limit                 |
| ------------------------------- | -------------------------- |
| Worker requests                 | 100,000 a day, per account |
| Worker CPU time                 | 10 ms per request          |
| Outgoing calls per invocation   | 50                         |
| Durable Object requests         | 100,000 a day              |
| Durable Object duration         | 13,000 GB-s a day          |
| Durable Object rows written     | 100,000 a day              |
| Durable Object storage          | 5 GB per account           |
| Firestore reads / writes        | 50,000 / 20,000 a day      |
| Firestore storage               | 1 GB                       |
| Firebase confirmation e-mails   | 1,000 a day                |
| Firebase password reset e-mails | 150 a day                  |

SlideZap estimates its own Cloudflare usage. At 80% of the daily requests or rows it opens no new
room, and at 80% of the storage it takes no upload; talks already on air go on. It is an estimate:
it does not see other Workers of the same account, static files, the panel's own API calls, the
images of the slides that people download after a talk (one request per slide) or Durable Object
duration. Watch the Cloudflare dashboard, especially at first. The rough planning
figure is about 14 one-hour talks with 150 people a day; it has not been measured in production.

### Ceilings of one room

So that one room cannot spend the day's allowance, it also has ceilings of its own
(`packages/protocol/src/limits.ts`): how often one phone may send messages and change its vote,
3,000 devices per room and 600 new ones a minute, 3,000 changed votes per poll, and 10 abuse
reports per reason a day (200 in all). People past a ceiling still follow the slides; they are
not counted and nothing is written for them.

## 10. Rolling back

```sh
pnpm --filter @slidezap/realtime exec wrangler deployments list
pnpm --filter @slidezap/realtime exec wrangler rollback <version-id>
```

A rollback replaces the Worker and the site files together, and drops open connections like any
deploy. It does not undo data: Durable Object schemas only move forward, and Cloudflare refuses to
roll back across a change of Durable Object classes. For Firestore rules and indexes, check out
the earlier commit and run the command of step 2 again. To stop new activity while you look into a
problem, use `node scripts/admin.mjs rooms closed` and `uploads closed`.

If the key leaks: delete it in Google Cloud, create another and put it with `wrangler secret put`.
