# syntax=docker/dockerfile:1
# Site, API and live rooms in one container, on Cloudflare's open source runtime (workerd).
# How to build and run it: docs/SELF-HOSTING.md
FROM node:22.23.5-bookworm-slim AS build
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=1 WRANGLER_SEND_METRICS=false
RUN corepack enable
WORKDIR /src
COPY . .
RUN --mount=type=cache,target=/pnpm-store \
  pnpm install --frozen-lockfile --store-dir /pnpm-store \
  --filter @slidezap/web... --filter @slidezap/realtime...

# Public values: they end up in the pages.
ARG APP_ORIGIN
ARG PUBLIC_FIREBASE_PROJECT_ID
ARG PUBLIC_FIREBASE_API_KEY
ARG PUBLIC_FIREBASE_AUTH_DOMAIN
ARG PUBLIC_FIREBASE_APP_ID
ARG PUBLIC_GOOGLE_LOGIN=off
ARG CONTACT_EMAIL
ARG SERVER_PLACE
ARG SERVER_PLACE_EN
# Only when the slide images are in a bucket.
ARG IMAGES_PLACE
ARG IMAGES_PLACE_EN
# Left out, a value would silently fall back to the one of the local emulators.
RUN : "${APP_ORIGIN:?}" "${PUBLIC_FIREBASE_PROJECT_ID:?}" "${PUBLIC_FIREBASE_API_KEY:?}" \
    "${PUBLIC_FIREBASE_AUTH_DOMAIN:?}" "${PUBLIC_FIREBASE_APP_ID:?}" "${CONTACT_EMAIL:?}" \
    "${SERVER_PLACE:?}" \
  && pnpm --filter @slidezap/web run build \
  && node scripts/build-server.mjs

# The operator scripts: docker build --target admin
FROM build AS admin
ENTRYPOINT ["node", "scripts/admin.mjs"]

FROM docker.io/cloudflare/workerd:1.20261217.1
# The image has no shell; this is only for the health check.
COPY --from=busybox:1.37.0-musl /bin/busybox /usr/local/bin/busybox
COPY --from=build /src/dist/server/ /app/
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["/usr/local/bin/busybox", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8787/robots.txt"]
# Static files, the daily job and the rate limits are behind this flag in workerd.
CMD ["--experimental", "--verbose", "--data-dir=/data", "--env-file=/run/slidezap.env"]
