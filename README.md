# SlideZap

**English** · [Português](README.pt-BR.md)

SlideZap is a free, open source tool for talks. The speaker uploads a PDF and runs the talk from a phone.
The audience opens a link or scans a QR code, with no account, and follows the current slide, opens the
links, reacts and votes.

> Under construction. This page lists only what already works.

## What works today

- A live room: the phone changes the slide, and the big screen and the audience follow it.
- Pairing without passwords: a one-time PIN for the big screen and a one-time link for the phone.
- Audience page: current slide, links, reactions and voting. It reconnects by itself and falls back to
  plain HTTP where WebSockets are blocked.
- Big screen driven by keyboard or clicker, which goes on when the network drops.
- Audience tools: enlarge the slide, look back at earlier ones, copy and share the links.
- Presenter tools on the phone: laser pointer and spotlight on the big screen, notes, a timer that compares
  the pace with the plan, black screen, large QR and pausing the slides on the phones.
- A light and a dark theme.
- An optional quiz, off by default: the question on the big screen, answers on the phones, the faster right
  answers worth more, a podium at the end and the results in the talk report.
- The big screen stores every slide, so it can even be reloaded without a network.
- Accounts by e-mail and password, by invitation or open sign-up.
- The panel: send a PDF, which is read in the browser, review the links it has, write notes, open a room,
  pair the devices and see a summary at the end.
- The full report of each talk, over time and by slide, with export to JSON. After a rehearsal the numbers can
  be reset.
- A home page, privacy and terms pages in both languages, a form to report a talk and account deletion.
- For whoever runs the site: a daily clean-up of expired data, caps that keep it within the free plans, and
  scripts to invite, block, take a talk down and back up.

## Run it locally

You need Node 22.19 or newer, pnpm 12 and Java 25 (the Firebase emulators need it).

```sh
pnpm install
pnpm dev
```

`pnpm dev` starts the Firebase emulators, the Worker on port 8787 and the site on port 5173. It uses the
demo project `demo-slidezap`, which never reaches a real Firebase project.

## Build and test

```sh
pnpm exec playwright install chromium webkit
pnpm verify
```

`pnpm verify` runs formatting, lint, types, unit and Worker tests, the build, the size budgets and the
browser tests.

## Layout

| Folder              | What it holds                                                  |
| ------------------- | -------------------------------------------------------------- |
| `apps/web`          | The site: panel, screen, remote and audience pages (SvelteKit) |
| `apps/realtime`     | The Cloudflare Worker and its Durable Objects                  |
| `packages/protocol` | Messages, schemas and the pure room logic, shared by both      |
| `packages/ingest`   | PDF reading, which runs in the speaker's browser               |

## Privacy

The audience has no account: each device gets a random, temporary id, and IP addresses are not stored.
The original PDF never leaves the speaker's computer. [docs/PRIVACY.md](docs/PRIVACY.md) lists what is stored
and for how long.

## Going live

[docs/DEPLOY.md](docs/DEPLOY.md) describes the setup on Firebase and Cloudflare. [docs/LOAD-TEST.md](docs/LOAD-TEST.md)
has the measurements of a full room, taken on one computer and not on Cloudflare.

## Security

See [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). The Sofia Sans fonts are under the SIL Open Font License 1.1.
