import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { FREE_TIER, LIMITS } from '@slidezap/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { imageBucket, s3Bucket, signedHeaders, type Bucket } from '../src/deck/bucket.js';
import type { DeckDO } from '../src/deck/DeckDO.js';
import { checkEnv, type Env } from '../src/env.js';
import { imageHash, sha256Hex } from '../src/lib/crypto.js';
import { QuotaDO } from '../src/quota/QuotaDO.js';
import { call, productionEnv } from './helpers.js';
import { useMemoryBucket } from './memory-bucket.js';

const CONFIGURED = {
  IMAGE_BUCKET_URL: 'https://storage.example/slides',
  IMAGE_BUCKET_KEY_ID: 'key',
  IMAGE_BUCKET_SECRET: 'secret',
};
const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
const deckStub = (id: string) => env.DECK.get(env.DECK.idFromName(id));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('signedHeaders', () => {
  // The examples of the S3 documentation, with the keys and signatures printed there.
  it.each([
    [
      '/test.txt',
      { range: 'bytes=0-9' },
      'f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    ],
    ['/?lifecycle=', {}, 'fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543'],
    [
      '/?max-keys=2&prefix=J',
      {},
      '34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7',
    ],
  ])('signs GET %s as the S3 documentation does', async (path, headers, signature) => {
    const signed = await signedHeaders(
      {
        keyId: 'AKIAIOSFODNN7EXAMPLE',
        secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
        region: 'us-east-1',
      },
      {
        method: 'GET',
        url: new URL(path, 'https://examplebucket.s3.amazonaws.com'),
        headers,
        bodyHash: await sha256Hex(''),
      },
      new Date('2013-05-24T00:00:00Z'),
    );
    expect(signed['authorization']).toMatch(new RegExp(`Signature=${signature}$`));
  });
});

describe('s3Bucket', () => {
  const bucket = () => imageBucket({ ...env, ...CONFIGURED }) as Bucket;
  /** Answers in turn, and gives the requests that were made. */
  function answers(...responses: (Response | Error)[]) {
    const requests: Request[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      requests.push(new Request(input as RequestInfo, init as RequestInit));
      const next = responses.shift();
      if (!next || next instanceof Error) throw next ?? new Error('one request too many');
      return next;
    });
    return requests;
  }
  const page = (keys: string[], truncated: boolean) =>
    new Response(
      `<ListBucketResult><IsTruncated>${truncated}</IsTruncated>${keys
        .map((key) => `<Contents><Key>${key}</Key></Contents>`)
        .join('')}</ListBucketResult>`,
    );

  it('keeps an image under the path of the bucket, signed and with its type', async () => {
    const requests = answers(new Response());
    await bucket().put('decks/a/1', bytes('one'));
    const [request] = requests;
    expect(request?.method).toBe('PUT');
    expect(request?.url).toBe('https://storage.example/slides/decks/a/1');
    expect(request?.headers.get('content-type')).toBe('image/webp');
    expect(request?.headers.get('authorization')).toMatch(
      /^AWS4-HMAC-SHA256 Credential=key\/\d{8}\/auto\/s3\/aws4_request, SignedHeaders=content-type;host;/,
    );
    expect(await request?.text()).toBe('one');
  });

  it('tells a missing image from a bucket that does not answer', async () => {
    answers(new Response(null, { status: 404 }));
    expect(await bucket().get('decks/a/1')).toBeNull();
    answers(new Response('decks/a/1', { status: 403 }));
    await expect(bucket().get('decks/a/1')).rejects.toThrow('the image bucket answered 403');
  });

  it('asks a second time, and no third', async () => {
    answers(new Response(null, { status: 503 }), new Response('one'));
    expect(await bucket().get('decks/a/1')).toEqual(bytes('one'));
    answers(new Error('connection lost'), new Response('one'));
    expect(await bucket().get('decks/a/1')).toEqual(bytes('one'));
    const requests = answers(...Array.from({ length: 3 }, () => new Response('', { status: 500 })));
    await expect(bucket().get('decks/a/1')).rejects.toThrow('500');
    expect(requests).toHaveLength(2);
  });

  it('erases page after page, sparing what is to be kept', async () => {
    const requests = answers(
      page(['decks/a/1', 'decks/a/2'], true),
      new Response('<DeleteResult/>'),
      page(['decks/a/3'], false),
      new Response('<DeleteResult/>'),
    );
    await bucket().clear('decks/a/', new Set(['decks/a/2']));
    expect(requests.map(({ method, url }) => [method, new URL(url).search])).toEqual([
      ['GET', '?list-type=2&prefix=decks%2Fa%2F'],
      ['POST', '?delete='],
      ['GET', '?list-type=2&prefix=decks%2Fa%2F&start-after=decks%2Fa%2F2'],
      ['POST', '?delete='],
    ]);
    const erased = await Promise.all([requests[1], requests[3]].map((request) => request?.text()));
    expect(erased.map((body) => body?.match(/<Key>[^<]+/g))).toEqual([
      ['<Key>decks/a/1'],
      ['<Key>decks/a/3'],
    ]);
  });

  it('is not content with a success that lists objects it kept', async () => {
    answers(
      page(['decks/a/1'], false),
      new Response('<DeleteResult><Error></Error></DeleteResult>'),
    );
    await expect(bucket().clear('decks/a/')).rejects.toThrow('kept');
  });
});

describe('a deck whose images are in a bucket', () => {
  let objects: Map<string, ArrayBuffer>;
  let reads: string[];
  let bucket: Bucket;

  beforeEach(() => {
    ({ bucket, objects, reads } = useMemoryBucket());
  });

  async function image(n: number, text: string, size: 1280 | 1920 = 1280) {
    const data = bytes(text);
    return { n, size, hash: await imageHash(data), data };
  }
  const hashes = () => [...objects.keys()].map((key) => key.split('/').at(-1)).sort();

  /** Straight on the object, for what fails or has to overlap: a stub would carry it elsewhere. */
  const inside = (id: string, work: (deck: DeckDO) => Promise<void>) =>
    runInDurableObject<DeckDO, void>(deckStub(id), work);

  /** Holds the next upload at the door of the bucket until it is let in. */
  function holdUpload() {
    const { put } = bucket;
    let letIn = () => {};
    const door = new Promise<void>((resolve) => (letIn = resolve));
    const arrived = new Promise<void>((resolve) => {
      bucket.put = async (key, data) => {
        bucket.put = put;
        resolve();
        await door;
        await put(key, data);
      };
    });
    return { arrived, letIn: () => letIn() };
  }

  it('keeps the list here and the bytes there, and serves them', async () => {
    const deck = deckStub('bucket-serve');
    const cover = await image(1, 'cover');
    expect(await deck.put(cover)).toEqual({ existed: false });
    expect(await deck.put(cover)).toEqual({ existed: true });
    expect(await deck.list()).toEqual([{ n: 1, size: 1280, hash: cover.hash, bytes: 5 }]);
    await runInDurableObject(deck, (_deck, state) => {
      const kept = state.storage.sql.exec('SELECT data FROM images').toArray();
      expect(kept).toEqual([{ data: null }]);
    });
    expect(hashes()).toEqual([cover.hash]);

    const response = await call(
      `/img/bucket-serve/${cover.hash}`,
      {},
      { ...env, IMAGE_CACHE: 'off' },
    );
    expect(response.headers.get('content-type')).toBe('image/webp');
    expect(await response.arrayBuffer()).toEqual(cover.data);
    expect(await deck.get('0'.repeat(32))).toBeNull();
  });

  it('reads an image once for a whole room, and forgets the oldest ones', async () => {
    const deck = deckStub('bucket-room');
    const slides = await Promise.all(Array.from({ length: 14 }, (_, i) => image(i + 1, `s${i}`)));
    for (const slide of slides) await deck.put(slide);
    const first = slides[0]?.hash as string;

    await Promise.all(Array.from({ length: 50 }, () => deck.get(first)));
    expect(reads).toHaveLength(1);
    for (const { hash } of slides) await deck.get(hash);
    expect(reads).toHaveLength(14);
    await deck.get(slides[13]?.hash as string);
    expect(reads).toHaveLength(14);
    await deck.get(first);
    expect(reads).toHaveLength(15);
  });

  it('does not remember a read that failed', async () => {
    await inside('bucket-read-fails', async (deck) => {
      const cover = await image(1, 'cover');
      await deck.put(cover);
      const { get } = bucket;
      bucket.get = async () => {
        throw new Error('bucket is down');
      };
      await expect(deck.get(cover.hash)).rejects.toThrow('bucket is down');
      bucket.get = get;
      expect(await deck.get(cover.hash)).toEqual(cover.data);
    });
  });

  it('records nothing when the upload fails', async () => {
    await inside('bucket-upload-fails', async (deck) => {
      const { put } = bucket;
      bucket.put = async () => {
        throw new Error('bucket is down');
      };
      const cover = await image(1, 'cover');
      await expect(deck.put(cover)).rejects.toThrow('bucket is down');
      expect(await deck.list()).toEqual([]);
      bucket.put = put;
      expect(await deck.put(cover)).toEqual({ existed: false });
    });
  });

  it('counts uploads in parallel towards the size limit', async () => {
    const deck = deckStub('bucket-full');
    const size = LIMITS.imageBytes;
    const fit = Math.floor(LIMITS.deckBytes / size);
    const uploads = Array.from({ length: fit + 3 }, (_, i) => ({
      n: i + 1,
      size: 1280 as const,
      hash: String(i).padStart(32, '0'),
      data: new ArrayBuffer(size),
    }));
    const results = await Promise.all(uploads.map((upload) => deck.put(upload)));
    expect(results.filter((result) => result.full)).toHaveLength(3);
    expect(await deck.totalBytes()).toBe(fit * size);
    await deck.tidy();
    expect(objects.size).toBe(fit);
  });

  it('tidies away replaced images, but not one that another slide shows', async () => {
    const deck = deckStub('bucket-tidy');
    const [cover, repeated, old, other] = await Promise.all([
      image(1, 'cover'),
      image(2, 'cover'),
      image(3, 'old'),
      image(1, 'new cover'),
    ]);
    await deckStub('bucket-neighbour').put(old);
    for (const upload of [cover, repeated, old, other, await image(3, 'new')])
      await deck.put(upload);
    await deck.tidy();
    const expected = [cover.hash, old.hash, other.hash, await imageHash(bytes('new'))].sort();
    expect(hashes()).toEqual(expected);
    expect(await deck.get(cover.hash)).toEqual(cover.data);
    expect(await deck.get(old.hash)).toBeNull();
    expect(await deckStub('bucket-neighbour').get(old.hash)).toEqual(old.data);
  });

  it('erases the images of a deck that lives on, and takes new ones', async () => {
    const deck = deckStub('bucket-destroy');
    const cover = await image(1, 'cover');
    await deck.put(cover);
    await deck.get(cover.hash);
    await deck.destroy();
    expect(objects.size).toBe(0);
    expect(await deck.get(cover.hash)).toBeNull();
    expect(await deck.put(cover)).toEqual({ existed: false });
    expect(await deck.get(cover.hash)).toEqual(cover.data);
  });

  it.each(['destroy', 'retire'] as const)(
    '%s waits for an image on its way, and leaves nothing behind',
    async (removal) => {
      await inside(`bucket-race-${removal}`, async (deck) => {
        await deck.put(await image(1, 'first'));
        const { arrived, letIn } = holdUpload();
        const upload = deck.put(await image(2, 'second'));
        await arrived;
        const removed = deck[removal]();
        const late = removed.then(async () => deck.put(await image(3, 'third')));
        letIn();
        expect(await upload).toEqual(
          removal === 'retire' ? { existed: false, retired: true } : { existed: false },
        );
        await removed;
        expect(await late).toEqual(
          removal === 'retire' ? { existed: false, retired: true } : { existed: false },
        );
        expect(objects.size).toBe(removal === 'retire' ? 0 : 1);
        expect(await deck.list()).toHaveLength(removal === 'retire' ? 0 : 1);
      });
    },
  );

  it('serves nothing once deleted, even if the bucket fails, and finishes when asked again', async () => {
    await inside('bucket-retire-fails', async (deck) => {
      const cover = await image(1, 'cover');
      await deck.put(cover);
      const { clear } = bucket;
      bucket.clear = async () => {
        throw new Error('bucket is down');
      };
      await expect(deck.retire()).rejects.toThrow('bucket is down');
      expect(await deck.get(cover.hash)).toBeNull();
      expect(await deck.put(cover)).toEqual({ existed: false, retired: true });
      expect(objects.size).toBe(1);
      bucket.clear = clear;
      await deck.retire();
      expect(objects.size).toBe(0);
    });
  });
});

describe('configuration', () => {
  it('needs the three values, or none', () => {
    const production = productionEnv();
    expect(imageBucket(production)).toBeNull();
    // On a server of its own, a value that was not given is an empty one.
    const empty = Object.fromEntries(Object.keys(CONFIGURED).map((name) => [name, '']));
    expect(checkEnv({ ...production, ...empty })).toBe(true);
    expect(imageBucket({ ...production, ...empty })).toBeNull();
    expect(checkEnv({ ...production, ...CONFIGURED })).toBe(true);
    expect(imageBucket({ ...production, ...CONFIGURED })).not.toBeNull();
    for (const name of Object.keys(CONFIGURED)) {
      expect(checkEnv({ ...production, ...CONFIGURED, [name]: '' }), name).toBe(false);
    }
  });

  it('signs for another region when one is given', async () => {
    const seen = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response());
    await s3Bucket({
      url: `${CONFIGURED.IMAGE_BUCKET_URL}/`,
      keyId: 'key',
      secret: 'secret',
      region: 'eu-west-1',
    }).put('a', bytes('a'));
    expect(String(seen.mock.calls[0]?.[0])).toBe('https://storage.example/slides/a');
    expect(JSON.stringify(seen.mock.calls[0]?.[1]?.headers)).toContain('/eu-west-1/s3/');
  });

  it('closes uploads at 80% of the bucket, not of the Durable Objects', async () => {
    const stub = env.QUOTA.get(env.QUOTA.idFromName('bucket-quota'));
    await runInDurableObject(stub, async (_quota, state) => {
      const inBucket = new QuotaDO(state, { ...env, ...CONFIGURED } as Env);
      const full = (FREE_TIER.bucketBytes * FREE_TIER.stopAtPercent) / 100;
      await inBucket.setDeck('a', full - 1);
      expect((await inBucket.status()).storageFull).toBe(false);
      expect((await new QuotaDO(state, env).status()).storageFull).toBe(true);
      await inBucket.setDeck('b', 1);
      expect((await inBucket.status()).storageFull).toBe(true);
    });
  });
});
