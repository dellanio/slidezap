# Load test of one room

## Question

Does one room hold its 300 phones while the presenter changes slides and the audience reacts, does it
turn away the ones above that, and does each client stay at no more than four batches a second?

## Method

`scripts/load.mjs` opens the audience sockets, and drives the remote and the screen of a room it
creates for itself. It ran against `wrangler dev` (4.176.0) and the Firebase Auth and Firestore
emulators. Each run had a new server with empty storage and a new room with random images of 60 to
120 KB. Phones connect over two seconds, offer WebSocket compression as browsers do, and fetch each
slide image over HTTP (the push of images over the socket was off).

The server, the emulators and the load generator shared one Linux virtual machine with 4 cores and
8 GB, which was also doing other work (load average between 1.7 and 5.9 during the runs).

- **Slide latency** starts when the remote asks for the slide and ends when a phone receives it.
- **Image ready** ends when that phone has downloaded the image.
- A **batch** is what the room sends on its 250 ms timer (votes, reactions). A slide change is sent
  at once, outside the timer.

## Results

### 60 s, a slide change every 2 s, one reaction per phone per second

Each size ran twice; the values are the range of the two runs.

| Phones asked                               | 150                         | 300                          | 500 (one run)       |
| ------------------------------------------ | --------------------------- | ---------------------------- | ------------------- |
| Joined and still connected at the end      | 150                         | 300                          | 300                 |
| Turned away with "room full" (close 4003)  | 0                           | 0                            | 200, and a late one |
| Phones on the last slide at the end        | 150                         | 300                          | 300                 |
| Slide latency, p50 / p95 / max (ms)        | 12–16 / 36–45 / 77–111      | 20–24 / 60–85 / 136–162      | 30 / 140 / 302      |
| Image ready, p50 / p95 / max (ms)          | 211–247 / 362–472 / 487–684 | 441–476 / 698–778 / 761–1011 | 526 / 1554 / 1884   |
| Most messages to a phone in one second     | 5                           | 5                            | 5                   |
| Server CPU, average / peak (% of one core) | 36–37 / 102                 | 58–61 / 135–172              | 58 / 158            |
| Server resident memory, peak (MB)          | 1,470                       | 2,030–2,120                  | 2,110               |

No phone had a socket error, no image request failed and the server logged no error. The 301st phone
onwards is closed with 4003 while the 300 inside keep receiving slides.

### Reaction burst, 30 s, no slide changes

|                                              | 200 phones, 1 reaction/s | 300 phones, 1 reaction every 300 ms |
| -------------------------------------------- | ------------------------ | ----------------------------------- |
| Most batches to a phone in one second        | 4                        | 4                                   |
| Gap between batches, p1 / p50 (ms)           | 250 / 259                | 249 / 263                           |
| Shortest time for five batches in a row (ms) | 1,024                    | 1,029                               |
| Most messages a second to the screen         | 4                        | 4                                   |
| Server CPU, average (% of one core)          | 26                       | 47                                  |

### Repeated with the limits per phone and per room

The runs above came before the caps on messages, votes and participants (`ROOM_CEILINGS`). With them,
on a busier machine (load average 6), the outcome was the same: 300 of 300 phones stayed to the end,
of 500 the room kept 300 and turned 200 away, and the burst stayed at four batches. No phone that
behaves as the page does was cut off. Slide latency p95 was 77 ms with 300 phones and 244 ms with 500
asked; images took longer (p95 1.2 s and 4.6 s), with other work competing for the processor.

### Why a client can see five messages in a second

A second holds at most four batches plus the slide changes made in it. A slide change does not wait
for the timer, so with one change in the second a client receives five messages. This is what every
run with slide changes showed.

Those runs also counted five _batches_ inside one second now and then: in 0.3 to 1.5% of the
stretches of five batches, never shorter than 948 ms. The timer is armed again only after it fires, so
the server does not send them closer than 250 ms apart. The difference is the spread of arrival
times while the same machine was serving and receiving the slide images.

## What this does not prove

- There is no real network: no latency, no slow or lossy phones, no shared event Wi-Fi.
- It is not Cloudflare. CPU time limits, Durable Object memory and duration, the edge cache, edge
  compression, rate limits per address and billing cannot be observed locally.
- CPU and memory are those of the whole local runtime (Wrangler and `workerd`), not of one Durable
  Object, and images are served by that same process.
- One room at a time, 60 s at most. It says nothing about a one-hour talk or about many rooms.
- The phones are sockets, not browsers: nothing is decoded or drawn, and the phones turned away do not
  fall back to HTTP as the audience page does.
- The 1280 images are random bytes of a realistic size.

## How to repeat

Install as in the README, build the site once and start the local services with the Worker's own
address as the allowed origin:

```sh
pnpm install
pnpm build
APP_ORIGIN=http://localhost:8787 pnpm dev
```

In another terminal, restart `pnpm dev` between runs if you want each to start from empty memory:

```sh
node scripts/load.mjs --url http://localhost:8787 --dev-room --connections 150 --seconds 60 --react
node scripts/load.mjs --url http://localhost:8787 --dev-room --connections 300 --seconds 60 --react
node scripts/load.mjs --url http://localhost:8787 --dev-room --connections 500 --seconds 60 --react
node scripts/load.mjs --url http://localhost:8787 --dev-room --connections 200 --seconds 30 --react --nav-every 0
node scripts/load.mjs --url http://localhost:8787 --dev-room --connections 300 --seconds 30 --react --react-every 300 --nav-every 0
```

The script exits with 0 when every phone the room can take is still connected and on the last slide
and every phone above that was closed with 4003. `--json` prints every number. If the emulators are
not on their default ports, set `FIRESTORE_EMULATOR_HOST` and `FIREBASE_AUTH_EMULATOR_HOST`.
