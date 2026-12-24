# Running SlideZap on your own server

The Worker runs unchanged on [workerd](https://github.com/cloudflare/workerd), Cloudflare's open
source runtime, in one container: site, API, images and live rooms. Accounts and the database stay
in Firebase. For Cloudflare itself, see [DEPLOY.md](DEPLOY.md).

The browser tests run against both, on every change. What is different here:

- **One container, one machine.** Rooms and slide images live in SQLite files on a volume. There is
  no second copy of them unless you make it. The images can go to a bucket instead: see step 8.
- **workerd calls some features experimental**: static files, the daily job and the rate limits. The
  image turns them on, and its version is pinned. Read its release notes before raising it.
- **Rate limits are counted in memory** and start again when the container does.
- **The usage caps stay.** At 80% of 100,000 requests a day, of 100,000 rows written or of 5 GB of
  images (10 GB in a bucket), no new room or upload is taken. They were made for Cloudflare's free
  plan and here they protect the disk and the free plan of Firestore.

## 1. Firebase

Follow steps 1 to 3 of [DEPLOY.md](DEPLOY.md): project, sign-in, rules, indexes and a service account
that has only `roles/datastore.user`.

## 2. Build the image

Build on the server, or for its architecture; the image exists for `amd64` and `arm64`. Use a
clean copy of one commit and name the image after it:

```sh
VERSION=$(git rev-parse --short HEAD)
docker build -f deploy/Dockerfile -t slidezap:$VERSION \
  --build-arg APP_ORIGIN=https://example.com \
  --build-arg PUBLIC_FIREBASE_PROJECT_ID=<project-id> \
  --build-arg PUBLIC_FIREBASE_API_KEY=<apiKey of the web app> \
  --build-arg PUBLIC_FIREBASE_AUTH_DOMAIN=example.com \
  --build-arg PUBLIC_FIREBASE_APP_ID=<appId of the web app> \
  --build-arg CONTACT_EMAIL=<address shown on the privacy page> \
  .
```

These values are public: they end up in the pages. The privacy policy says that other companies take
part and that data leaves Brazil, without naming them, and tells people to ask you which they are.
Review that page and the terms before opening the site.

To count visits with Google Analytics, add `--build-arg PUBLIC_ANALYTICS_ID=<G-…>`. The public pages
then ask each visitor, load nothing before a yes, and the privacy policy tells about it. The audience,
the big screen, the phone control, sign-up and the panel are never counted.

## 3. Secrets

One file, outside the repository, that only the container's user can read:

```sh
sudo install -d -m 0755 /etc/slidezap
sudo install -m 0600 -o 65532 -g 65532 /dev/null /etc/slidezap/slidezap.env
```

```sh
FIREBASE_PROJECT_ID=<project-id>
APP_ORIGIN=https://example.com
FIREBASE_SERVICE_ACCOUNT=<the JSON key, in a single line, with no quotes around it>
```

Never add `FIRESTORE_EMULATOR_HOST` or `FIREBASE_AUTH_EMULATOR_HOST`.

### Check that whoever signs up is a person (optional)

With sign-up open to anyone, robots find it too. [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/)
is free and works on any site, whether or not Cloudflare hosts it. Create a **managed** widget with
the domain of the site, without `localhost`, and add its two keys to the same file:

```sh
TURNSTILE_SITE_KEY=<site key>
TURNSTILE_SECRET=<secret key>
```

From then on no account is created without the check, by e-mail or with Google. Accounts that
already exist never see it. With only one of the two keys the server refuses every request, so that
sign-up is never left open by mistake. Remove both to turn it off; neither way needs a new image.

The check happens where the account is created, on the server. Firebase still signs up whoever asks
it directly, but such a sign-in has no account here and can do nothing.

### Many new accounts at once

Two things hold back whoever opens accounts in bulk, with no setting:

- An account only sends presentations and opens rooms after its e-mail is confirmed.
- Addresses of throwaway e-mail services open no account, unless you invited them. The list is part
  of the image; `node scripts/update-disposable-domains.mjs` brings it up to date before a build. New
  services come up every day, so it stops most of them and not all.

To hear of it while it happens, add an address that takes a POST with `{"text": "..."}`, such as
the webhook of Slack, Mattermost or Google Chat, or a Telegram bot:

```sh
ALERT_WEBHOOK_URL=https://api.telegram.org/bot<token>/sendMessage?chat_id=<your chat>
```

From the eighth account opened within an hour it gets one message, in Portuguese, with the count and
nothing about the people; then at most one an hour. Without it, only the log says so. Nothing is closed
by itself: `signup invite`, in step 6, does it without a new image.

## 4. Run it

Copy [`deploy/compose.example.yaml`](../deploy/compose.example.yaml) to the server as
`docker-compose.yml`, set the network of your reverse proxy, and start it:

```sh
SLIDEZAP_VERSION=<version> docker compose up -d
docker inspect --format '{{.State.Health.Status}}' slidezap
```

The container publishes no port, runs as a user without privileges and writes only to its volume.

## 5. Reverse proxy

[`deploy/nginx.example.conf`](../deploy/nginx.example.conf) is a complete example. Whatever proxy
you use, it has to:

- end TLS: browsers only allow the service worker of the big screen and the room cookies over HTTPS;
- pass WebSockets on `/ws/`, with a timeout much longer than the default;
- **write `CF-Connecting-IP` with the visitor's address, over whatever came in the request.** The
  limits on wrong codes and on abuse reports count by it, and a visitor could forge it;
- keep addresses out of its logs, or change the privacy policy, which says they are not stored.

## 6. First account and administration

Sign-up starts closed. The scripts run from an image of their own:

```sh
docker build -f deploy/Dockerfile --target admin -t slidezap-admin:$VERSION <same build arguments> .
docker run --rm -it -v /path/to/key.json:/key.json:ro \
  -e GOOGLE_APPLICATION_CREDENTIALS=/key.json -e APP_ORIGIN=https://example.com \
  slidezap-admin:$VERSION signup open --project <project-id>
```

`--help` lists the other commands: invites, abuse reports, blocks and taking a talk off the air.

## 7. New versions and going back

Build the new image, then start it with the new tag. Open rooms lose their connection for a few
seconds and come back by themselves; still, do not do it during a talk. To go back, start the
previous tag: keep the last two.

**Going back does not undo data.** The rooms and images are in the `data` volume, whose format only
moves forward. Copy it before a version that changes `migrations` in `wrangler.jsonc`:

```sh
docker compose stop
docker run --rm -v slidezap_data:/data:ro -v "$PWD":/backup busybox tar -czf /backup/data.tgz -C /data .
docker compose up -d
```

Losing the volume loses the rooms on air and the slide images, not the accounts, links, notes or
reports: those are in Firestore. Sending the PDF again restores the images.

## 8. Slide images in a bucket (optional)

For a server with little disk. The images go to a private bucket behind the S3 API, such as
Cloudflare R2; the volume keeps the live rooms and the list of images. The bucket needs no public
address and no domain: only the server talks to it, and it delivers the images to the audience as
before, from memory while a slide is on screen.

1. Create the bucket, with public access off, and a key that can read and write the objects of that
   bucket only.
2. Add to `/etc/slidezap/slidezap.env`. With only some of the first three, the server refuses every
   request, so that images never end up on the disk by mistake:

   ```sh
   IMAGE_BUCKET_URL=https://<account-id>.r2.cloudflarestorage.com/<bucket>
   IMAGE_BUCKET_KEY_ID=<access key id>
   IMAGE_BUCKET_SECRET=<secret access key>
   # Anywhere but Cloudflare R2, the region of the bucket
   IMAGE_BUCKET_REGION=
   ```

Uploads stop at 8 GB, which is 80% of the free space of R2. **R2 asks for a payment card and charges
what goes past its free plan**, requests included, instead of stopping: set a billing alert.

Images sent before the bucket was set stay on the volume and are still served. The other way round
does not work: a server that loses the three values no longer finds the images in the bucket. Losing
the volume loses the list of images, and sending the PDFs again restores it.
