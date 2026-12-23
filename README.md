# SlideZap

**English** · [Português](README.pt-BR.md)

A free, open source tool for talks: run the slides from your phone while the audience follows, reacts and
votes on theirs.

**Use it at [slidezap.com.br](https://slidezap.com.br)**, or run your own.

[![CI](https://github.com/dellanio/slidezap/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/dellanio/slidezap/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![The big screen: a slide, the QR code of the room, floating reactions and a poll with 86 votes against 31](docs/images/big-screen.png)

_The big screen. The slide is never covered: the code, the reactions and the poll have their own space._

| ![The remote on a phone](docs/images/remote.png)                  | ![The audience page on a phone, with an open poll](docs/images/audience.png) |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| _The remote, on the speaker's phone: next slide, notes and pace._ | _The audience page, opened by the QR code, during a poll._                   |
| ![A quiz question on the big screen](docs/images/quiz.png)        | ![The summary of a talk](docs/images/summary.png)                            |
| _A quiz question, with the time left._                            | _The summary, ready when the talk ends._                                     |

The interface comes in Portuguese and English. The pictures use made-up data.

## The problem

Links on a slide are hard to copy, people at the back cannot read it, and the speaker is tied to the computer.
Tools that solve this often ask the audience for an account or an app, or charge for it.

## What it does

The speaker sends a PDF and opens a room. The audience scans a QR code or opens the link sent to them, on
WhatsApp for instance, with no account and no app.

- **Phone as the remote.** Slides, notes, a timer that compares the pace with the plan, laser pointer and
  spotlight, black screen, large QR code, and pausing the slides on the phones.
- **Audience page.** Current slide, enlarging it, looking back at earlier ones, links to open, copy and share,
  reactions and polls. Slides not shown yet are not sent.
- **Slides to take home.** When the talk ends, the audience can download the slides that were shown as a PDF,
  unless the speaker says no.
- **Slides made for the phone.** After the upload the speaker may pick one of five layouts and a palette, or the
  colours of the PDF itself. The phones then show the text in large letters, with the original one touch away; the
  big screen always shows the PDF. What cannot be adapted without losing something goes as a picture.
- **Big screen that does not stop.** It stores every slide. When the network drops, the keyboard or a clicker
  keeps driving it, and it can even be reloaded.
- **Pairing without passwords.** A one-time PIN for the big screen and a one-time link for the phone.
- **Quiz, optional.** Timed questions, points and a podium. The right answer leaves the server only when it is
  revealed.
- **Report.** Summary at the end, numbers over time and by slide, and export to JSON. After a rehearsal the
  numbers can be reset.
- **For whoever runs the site.** Invitations or open sign-up, reports of abuse, account deletion, a daily
  clean-up, caps that keep it within the free plans, and scripts to block, take down and back up.

## How it works

```text
 speaker's browser          Cloudflare                              Firebase
 ┌───────────────┐   ┌─────────────────────────────┐   ┌─────────────────────────┐
 │ reads the PDF │──▶│ Worker: site and API        │──▶│ Auth: speakers' sign-in │
 └───────────────┘   │  ├ one object per live room │   │ Firestore: accounts,    │
 big screen, remote ◀┼─▶│  (WebSocket, own storage)│   │ talks, notes, reports   │
 and audience        │  └ one object per PDF:      │   └─────────────────────────┘
                     │    the slide images         │
                     └─────────────────────────────┘
```

The PDF is turned into images in the speaker's browser and never uploaded. Each live room is one Durable
Object that holds the state and tells every device what its role may know. Phones that cannot keep a WebSocket
ask over plain HTTP.

| Folder              | What it holds                                                  |
| ------------------- | -------------------------------------------------------------- |
| `apps/web`          | The site: panel, screen, remote and audience pages (SvelteKit) |
| `apps/realtime`     | The Cloudflare Worker and its Durable Objects                  |
| `packages/protocol` | Messages, schemas and the pure room logic, shared by both      |
| `packages/ingest`   | PDF reading, which runs in the speaker's browser               |

## Installation

You need Node 22.19 or newer, pnpm 12 and Java 25 (the Firebase emulators need it).

```sh
git clone https://github.com/dellanio/slidezap.git
cd slidezap
pnpm install
pnpm dev
```

Then open <http://localhost:5173>. `pnpm dev` starts the Firebase emulators, the Worker on port 8787 and the site
on port 5173. It uses the demo project `demo-slidezap`, which never reaches a real Firebase project.

Accounts are by invitation until you say otherwise. With `pnpm dev` running, open the local sign-up from another
terminal; it takes up to a minute to have effect:

```sh
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/admin.mjs signup open
```

No e-mail is sent locally: the link that confirms the address is printed in the terminal of `pnpm dev`.

To put it online, use Cloudflare ([docs/DEPLOY.md](docs/DEPLOY.md)) or a container on your own server
([docs/SELF-HOSTING.md](docs/SELF-HOSTING.md)).

## Limitations

- It is new. The site runs in a container on one server, and has not been through a real event: no test yet on
  a projector, a clicker, event Wi-Fi or a room full of phones. Cloudflare's network was not tried either.
- It takes PDF only, so animations and videos are lost.
- A room takes 300 phones at once. The ones above that are told it is full.
- [The load test](docs/LOAD-TEST.md) covers one room for a minute, not a whole talk or many rooms.
- Anyone with the room code can spoil a big screen PIN by typing it wrong five times; the panel gives another.
- Jumping ahead releases the skipped slides to the audience.
- Phones on the plain HTTP fallback can follow, react and vote, but not play the quiz.
- The database can be backed up by a script, but there is none to restore it.
- The privacy and terms pages are a starting point: whoever runs a site must review them.

## Security and privacy

The audience has no account: each device gets a random, temporary id, and IP addresses are not stored. The
original PDF never leaves the speaker's computer: its images, text and links do.
[docs/PRIVACY.md](docs/PRIVACY.md) lists what is stored and for how long.

To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Build and test

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium webkit
pnpm verify
```

`pnpm verify` runs formatting, lint, types, unit and Worker tests, the build, the size budgets and the
browser tests. On Linux, WebKit may ask for system libraries:
`pnpm exec playwright install-deps webkit`.

What changed in each version is in [docs/releases](docs/releases/0.1.0.md).

## License

[MIT](LICENSE). Fonts and icons by others are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
