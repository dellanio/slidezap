# Experiment: slide images over the audience WebSocket

**Status:** built behind a switch that is **off**. The decision waits for a measurement in production.

## Question

Each slide image a phone downloads over HTTP costs one Worker request, and the free plan has 100,000
requests a day. Outgoing WebSocket messages are not billed. A 40-slide talk for 150 phones costs about
6,000 image requests. Can the room push the 1280 image over the socket it already holds, without
making slides slower to appear?

## What was built

When the slide the audience sees changes, the room reads its image from the deck once and sends every
audience socket a binary frame: the 16 bytes of the image hash, then the WebP bytes. A phone that
joins or reconnects gets the current one after its snapshot. Withheld and future images are never
sent. The snapshot says `images: 'ws'`, and the phone then waits up to 1.5 s for the frame before
asking over HTTP, which is also what it does if anything goes wrong.

## How it was measured

`scripts/load.mjs` against `wrangler dev` (4.176.0) on a 4-core Linux virtual machine that was also
doing other work. Server and load generator shared the machine. Each run had a fresh server, a new
room with random images of 60 to 120 KB, 30 s, one slide change every 2 s (15 changes) and one
reaction per phone per second. HTTP and WebSocket runs alternated, three rounds each. All times start
when the remote asks for the slide, except "on joining", which starts when the socket opens.

## Results with 150 phones

Ranges over the three rounds.

|                                                   | HTTP              | WebSocket         |
| ------------------------------------------------- | ----------------- | ----------------- |
| Joined and still connected at the end             | 150 of 150        | 150 of 150        |
| Slide change, p50 / p95 (ms)                      | 13–18 / 33–57     | 9–11 / 18–83      |
| Image ready, p50 / p95 (ms)                       | 227–284 / 312–486 | 117–152 / 241–326 |
| Image ready, max (ms)                             | 344–574           | 290–504           |
| Image on joining, p50 / p95 (ms)                  | 7–58 / 20–162     | 1–2 / 3–7         |
| Image requests over HTTP                          | 2,400             | 0                 |
| Image bytes received                              | 202–235 MB        | 195–221 MB        |
| Most messages to a phone in one second            | 5                 | 5, plus a frame   |
| Server CPU, average / 2 s peak (% of a core)      | 35–36 / 67–92     | 28–30 / 61–65     |
| Server resident memory, peak (idle: about 280 MB) | 896–905 MB        | 573–588 MB        |

## One probe with 300 phones

A single run of each, so only an indication. All 300 stayed connected.

|                                   | HTTP      | WebSocket |
| --------------------------------- | --------- | --------- |
| Image ready, p50 / p95 (ms)       | 439 / 620 | 263 / 498 |
| Image requests over HTTP          | 4,800     | 0         |
| Server CPU, average (% of a core) | 56        | 47        |
| Server resident memory, peak      | 1,304 MB  | 741 MB    |

## Compression

Like a browser, the load generator offers `permessage-deflate`, and the local server accepts it, so
each image is compressed once per phone for no gain: WebP does not shrink. Two more 150-phone runs
without it (`--no-deflate`) had the image ready in 15–19 ms p50 and 22–58 ms p95, with about half the
server CPU (16–17% on average). The machine was also less busy during those two. The compatibility
flag `no_web_socket_compression` turns it off for the whole Worker; it was not changed here.

## Conclusion

Locally the push does what it is meant to: image requests fall to zero, slide changes are not
noticeably slower and the image usually arrives sooner. A pass in Chromium and WebKit also showed
the pushed image on screen with no request to `/img`.

This **does not prove** how it behaves on Cloudflare's network:

- There is no real network: no latency, no slow or lossy phones, no shared event Wi-Fi.
- HTTP images come from the edge cache in production. Here they went through the local development
  proxy and its per-request log, which likely makes HTTP look worse than it is.
- Billing, Durable Object duration, compression at the edge and memory limits cannot be observed
  locally. The memory above is that of the whole local runtime, not of one Durable Object.

To settle before turning it on:

- Pushed images have no size limit of their own. An upload may be 1.5 MB, and 300 sockets queueing
  that much could exceed a Durable Object's memory.
- A phone cannot say which images it already has. It gets the current one again after reconnecting,
  and again when the presenter returns to an earlier slide, which spends its mobile data.
- Compare in production with a real talk or a load run: Worker requests, Durable Object duration,
  errors and time to image, with compression on and off.

## How to turn it on

Set `IMAGES_OVER_WS` to `on` in the `vars` of `apps/realtime/wrangler.jsonc` and deploy, never during
a talk. Any other value, or none, keeps it off.

To repeat the measurement, after `pnpm build`, keep the Auth and Firestore emulators running in one
terminal, at the root:

```sh
pnpm exec firebase emulators:start --only auth,firestore --project demo-slidezap
```

Start the Worker in a second one:

```sh
cd apps/realtime
pnpm exec wrangler dev --port 8787 --var IMAGES_OVER_WS:on \
  --var FIREBASE_PROJECT_ID:demo-slidezap --var APP_ORIGIN:http://localhost:8787 \
  --var FIRESTORE_EMULATOR_HOST:127.0.0.1:8080 --var FIREBASE_AUTH_EMULATOR_HOST:127.0.0.1:9099
```

And run the load in a third one, at the root:

```sh
node scripts/load.mjs --url http://localhost:8787 --dev-room --connections 150 --seconds 30 --react --images ws
```

`--dev-room` creates a throwaway account in the emulators and opens a room of its own with it, the
same way the panel does. For the HTTP side, leave `IMAGES_OVER_WS` out and use `--images http`.

The results above were taken before rooms belonged to accounts, when the script created them with a
development route that no longer exists. The traffic of the talk that is measured is the same.
