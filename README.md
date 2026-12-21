# SlideZap

**English** · [Português](README.pt-BR.md)

SlideZap is a free, open source tool for talks. The speaker uploads a PDF and runs the talk from a phone.
The audience opens a link or scans a QR code, with no account, and follows the current slide, opens the
links, reacts and votes.

> Under construction. This page lists only what already works.

## What works today

- The monorepo, the shared protocol package and its tests.
- A Worker that serves the site and `GET /api/config`.
- The visual base: tokens, fonts and components.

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
The original PDF never leaves the speaker's computer.

## Security

See [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). The Sofia Sans fonts are under the SIL Open Font License 1.1.
