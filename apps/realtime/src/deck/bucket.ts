/*
 * Slide images outside the server: a private bucket behind the S3 API, which Cloudflare R2 and most
 * object stores speak. Only the few calls the images need, signed with AWS Signature Version 4.
 */
import { hasImageBucket, type Env } from '../env.js';
import { sha256Hex } from '../lib/crypto.js';

export interface Bucket {
  put(key: string, data: ArrayBuffer): Promise<void>;
  /** Null when there is no such object. */
  get(key: string): Promise<ArrayBuffer | null>;
  /** Erases every object whose key starts with `prefix`, except the ones to keep. */
  clear(prefix: string, keep?: ReadonlySet<string>): Promise<void>;
}

export interface BucketOptions {
  /** Address of the bucket, path style: `https://<endpoint>/<bucket>`. */
  url: string;
  keyId: string;
  secret: string;
  region: string;
}

interface Call {
  method: 'GET' | 'PUT' | 'POST';
  /** Letters, digits, `-`, `_`, `.` and `/` only, which need no escaping. */
  key?: string;
  query?: Record<string, string>;
  headers?: Record<string, string>;
  body?: ArrayBuffer | Uint8Array<ArrayBuffer>;
}

const TIMEOUT_MS = 10_000;
const ATTEMPTS = 2;
const encoder = new TextEncoder();
const EMPTY = new Uint8Array(0);

async function hmac(key: BufferSource, text: string): Promise<ArrayBuffer> {
  const algorithm = { name: 'HMAC', hash: 'SHA-256' };
  const imported = await crypto.subtle.importKey('raw', key, algorithm, false, ['sign']);
  return crypto.subtle.sign('HMAC', imported, encoder.encode(text));
}

const hex = (data: ArrayBuffer) =>
  Array.from(new Uint8Array(data), (byte) => byte.toString(16).padStart(2, '0')).join('');

/** What the signature needs escaped, beyond what `encodeURIComponent` already does. */
const escape = (text: string) =>
  encodeURIComponent(text).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );

/** The headers of a request, its signature among them. The body goes in as its SHA-256. */
export async function signedHeaders(
  options: Omit<BucketOptions, 'url'>,
  request: { method: string; url: URL; headers?: Record<string, string>; bodyHash: string },
  now = new Date(),
): Promise<Record<string, string>> {
  const time = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const day = time.slice(0, 8);
  const { method, url, bodyHash } = request;
  const headers: Record<string, string> = {
    ...request.headers,
    'x-amz-content-sha256': bodyHash,
    'x-amz-date': time,
  };
  const signed = Object.entries({ ...headers, host: url.host }).sort(([a], [b]) =>
    a < b ? -1 : 1,
  );
  const names = signed.map(([name]) => name).join(';');
  const canonical = [
    method,
    url.pathname,
    url.search.slice(1),
    ...signed.map(([name, value]) => `${name}:${value}`),
    '',
    names,
    bodyHash,
  ].join('\n');

  const scope = `${day}/${options.region}/s3/aws4_request`;
  let key: BufferSource = encoder.encode(`AWS4${options.secret}`);
  for (const part of scope.split('/')) key = await hmac(key, part);
  const signature = hex(
    await hmac(key, ['AWS4-HMAC-SHA256', time, scope, await sha256Hex(canonical)].join('\n')),
  );
  headers['authorization'] =
    `AWS4-HMAC-SHA256 Credential=${options.keyId}/${scope}, SignedHeaders=${names}, Signature=${signature}`;
  return headers;
}

export function s3Bucket(options: BucketOptions): Bucket {
  const base = options.url.replace(/\/+$/, '');

  /** Every call may be repeated, so one that got no proper answer is. */
  async function call({ method, key, query = {}, headers, body = EMPTY }: Call) {
    const search = Object.keys(query)
      .sort()
      .map((name) => `${escape(name)}=${escape(query[name] ?? '')}`)
      .join('&');
    const url = new URL(`${base}${key ? `/${key}` : ''}${search && `?${search}`}`);
    const bodyHash = await sha256Hex(body);
    for (let attempt = 1; ; attempt += 1) {
      const last = attempt === ATTEMPTS;
      try {
        const response = await fetch(url, {
          method,
          headers: await signedHeaders(options, {
            method,
            url,
            bodyHash,
            ...(headers && { headers }),
          }),
          ...(method === 'GET' ? {} : { body }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (last || (response.status < 500 && response.status !== 429)) return response;
        await response.body?.cancel();
      } catch (error) {
        if (last) throw error;
      }
    }
  }

  /** Only the status: the answer may name the key that was used. */
  async function expectOk(response: Response): Promise<Response> {
    if (response.ok) return response;
    await response.body?.cancel();
    throw new Error(`the image bucket answered ${response.status}`);
  }

  async function erase(keys: string[]): Promise<void> {
    const objects = keys.map((key) => `<Object><Key>${key}</Key></Object>`).join('');
    const body = encoder.encode(`<Delete><Quiet>true</Quiet>${objects}</Delete>`);
    const md5 = new Uint8Array(await crypto.subtle.digest('MD5', body));
    const response = await expectOk(
      await call({
        method: 'POST',
        query: { delete: '' },
        headers: {
          'content-md5': btoa(String.fromCharCode(...md5)),
          'content-type': 'application/xml',
        },
        body,
      }),
    );
    // Failures come one by one inside an answer that is itself a success.
    if ((await response.text()).includes('<Error>'))
      throw new Error('the image bucket kept objects');
  }

  return {
    async put(key, data) {
      const headers = { 'content-type': 'image/webp' };
      const response = await expectOk(await call({ method: 'PUT', key, headers, body: data }));
      await response.body?.cancel();
    },

    async get(key) {
      const response = await call({ method: 'GET', key });
      if (response.status === 404) {
        await response.body?.cancel();
        return null;
      }
      return (await expectOk(response)).arrayBuffer();
    },

    async clear(prefix, keep = new Set()) {
      let after = '';
      for (;;) {
        const query = { 'list-type': '2', prefix, ...(after && { 'start-after': after }) };
        const page = await (await expectOk(await call({ method: 'GET', query }))).text();
        const keys = Array.from(page.matchAll(/<Key>([^<]+)<\/Key>/g), (match) => match[1] ?? '');
        const unwanted = keys.filter((key) => key.startsWith(prefix) && !keep.has(key));
        if (unwanted.length) await erase(unwanted);
        after = keys.at(-1) ?? '';
        if (!after || !page.includes('<IsTruncated>true</IsTruncated>')) return;
      }
    },
  };
}

/** The bucket of this installation, or null when the images stay in the Durable Objects. */
export function imageBucket(env: Env): Bucket | null {
  if (!hasImageBucket(env)) return null;
  return s3Bucket({
    url: env.IMAGE_BUCKET_URL ?? '',
    keyId: env.IMAGE_BUCKET_KEY_ID ?? '',
    secret: env.IMAGE_BUCKET_SECRET ?? '',
    region: env.IMAGE_BUCKET_REGION || 'auto',
  });
}
