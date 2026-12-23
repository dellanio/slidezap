import {
  PLAIN_COLORS,
  type Deck,
  type DeckLink,
  type DeckPhone,
  type DeckPhoneRequest,
  type ImageSize,
} from '@slidezap/protocol';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client.ts';
import { rememberUpload, matchFile, type Store } from './resume.ts';
import {
  UploadJob,
  UploadQueue,
  type UploadApi,
  type UploadDeps,
  type UploadState,
} from './upload.ts';

const noWait = async () => {};
const images = (slides: number) =>
  Array.from({ length: slides }, (_, i) =>
    ([1280, 1920] as ImageSize[]).map((size) => ({
      n: i + 1,
      size,
      blob: new Blob([`${i + 1}-${size}`]),
      sha256: 'a'.repeat(64),
    })),
  ).flat();
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('upload queue', () => {
  it('sends three at a time and reports each one', async () => {
    let running = 0;
    let most = 0;
    const progress: number[] = [];
    const queue = new UploadQueue(
      images(5),
      async () => {
        most = Math.max(most, ++running);
        await tick();
        running--;
      },
      { onProgress: (done) => progress.push(done) },
    );
    await queue.run();
    expect(most).toBe(3);
    expect(progress).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('tries each image three times before giving up', async () => {
    let calls = 0;
    const queue = new UploadQueue(
      images(1).slice(0, 1),
      async () => {
        if (++calls < 3) throw new ApiError('unavailable', 503);
      },
      { wait: noWait },
    );
    await queue.run();
    expect(calls).toBe(3);

    const send = vi.fn(async () => {
      throw new ApiError('unavailable', 503);
    });
    const failing = new UploadQueue(images(1).slice(0, 1), send, { wait: noWait });
    await expect(failing.run()).rejects.toMatchObject({ code: 'unavailable' });
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('does not insist on a refusal, and stops the other workers', async () => {
    const send = vi.fn(async () => {
      await tick();
      throw new ApiError('too_large', 413);
    });
    const queue = new UploadQueue(images(10), send, { wait: noWait });
    await expect(queue.run()).rejects.toMatchObject({ code: 'too_large' });
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('sends only what is missing, also when run again', async () => {
    const sent: string[] = [];
    let failures = 3;
    const queue = new UploadQueue(
      images(3),
      async ({ n, size }) => {
        if (n === 3 && size === 1920 && failures-- > 0) throw new ApiError('internal', 500);
        sent.push(`${n}:${size}`);
      },
      { concurrency: 1, wait: noWait },
    );
    queue.skip([
      [1, 1280],
      [1, 1920],
      [9, 1280],
    ]);
    await expect(queue.run()).rejects.toBeInstanceOf(ApiError);
    expect(sent).toEqual(['2:1280', '2:1920', '3:1280']);
    await queue.run();
    expect(sent).toEqual(['2:1280', '2:1920', '3:1280', '3:1920']);
    expect(queue.done).toBe(queue.total);
  });

  it('stops when cancelled, also between tries', async () => {
    const controller = new AbortController();
    const send = vi.fn(async () => {
      controller.abort();
      throw new ApiError('unavailable', 0);
    });
    const queue = new UploadQueue(images(4), send, { concurrency: 1 });
    await expect(queue.run(controller.signal)).rejects.toThrow();
    expect(send).toHaveBeenCalledTimes(1);
  });
});

function memory(): Store {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
}

const deck = (over: Partial<Deck> = {}): Deck => ({
  id: 'deck1',
  title: 'T',
  slideCount: 2,
  bytes: 0,
  imagesState: 'uploading',
  slides: [],
  plannedMinutes: null,
  settings: { theme: 'ultravioleta', reactions: ['clap'], download: true },
  linkCount: 0,
  createdAt: 0,
  updatedAt: 0,
  lastUsedAt: 0,
  rev: 1,
  ...over,
});

const link: DeckLink = {
  id: 'l1',
  slide: 1,
  label: 'Guia',
  url: 'https://example.com/',
  active: true,
};

const reading = {
  own: PLAIN_COLORS,
  slides: [{ n: 1, content: { kind: 'cover' as const, title: 'S' } }],
};

function setup(options: {
  present?: [number, ImageSize][];
  links?: DeckLink[];
  pages?: number;
  putImage?: UploadApi['putImage'];
  store?: Store;
  fingerprint?: string;
  phone?: DeckPhone;
  download?: boolean;
}) {
  const pages = options.pages ?? 2;
  const sent: string[] = [];
  const store = options.store ?? memory();
  const api = {
    createDeck: vi.fn(async () => ({ deck: deck({ slideCount: pages }) })),
    deleteDeck: vi.fn(async () => {}),
    listImages: vi.fn(async () => ({ present: options.present ?? [] })),
    putImage: vi.fn(
      options.putImage ??
        (async (_id, { n, size }) => {
          sent.push(`${n}:${size}`);
          return { hash: 'h', bytes: 1 };
        }),
    ),
    getDeck: vi.fn(async () => ({
      deck: deck({ rev: 4 }),
      links: options.links ?? [],
      notes: {},
    })),
    patchDeck: vi.fn(async () => ({ deck: deck() })),
    finishDeck: vi.fn(async () => ({ deck: deck({ imagesState: 'ready' }) })),
    getPhone: vi.fn(async () => ({ phone: options.phone ?? null, rev: 5 })),
    putPhone: vi.fn(async (_id: string, { rev, ...phone }: DeckPhoneRequest) => ({
      phone,
      rev: rev + 1,
    })),
  } satisfies UploadApi;
  const deps: UploadDeps = {
    api,
    store,
    wait: noWait,
    fallbackTitle: (n) => `Slide ${n}`,
    defaultTitle: () => 'Apresentação',
    download: options.download ?? true,
    ingest: {
      inspectPdf: async () => ({ ok: true, pages }),
      fingerprint: async () => options.fingerprint ?? 'fp',
      readPdf: async (_file, read) => {
        for (let n = 0; n <= pages; n++) read?.onProgress?.(n, pages);
        return {
          ok: true,
          quality: 0.82,
          images: images(pages),
          links: [link],
          phone: reading,
          slides: Array.from({ length: pages }, (_, i) => ({ n: i + 1, title: 'S', w: 16, h: 9 })),
        };
      },
    },
  };
  const states: UploadState[] = [];
  const job = (decks: Deck[] = [], target: Deck | null = null) =>
    new UploadJob(deps, new File(['%PDF-'], 'Minha_palestra.pdf'), decks, target, (state) =>
      states.push(state),
    );
  const phase = () => states[states.length - 1]?.phase;
  return { api, store, sent, states, job, phase };
}

describe('upload job', () => {
  it('creates the deck, sends everything, then links and finish', async () => {
    const { api, sent, states, job, store } = setup({});
    await job().start();
    expect(api.createDeck).toHaveBeenCalledWith({
      title: 'Minha palestra',
      slideCount: 2,
      download: true,
    });
    expect(sent.sort()).toEqual(['1:1280', '1:1920', '2:1280', '2:1920']);
    expect(api.patchDeck).toHaveBeenCalledWith('deck1', { rev: 4, links: [link] });
    expect(api.finishDeck).toHaveBeenCalledOnce();
    expect(api.putPhone).toHaveBeenCalledWith('deck1', {
      rev: 5,
      layout: null,
      palette: 'slides',
      pictures: [],
      ...reading,
    });
    expect(states.at(-1)).toEqual({ phase: 'done', deckId: 'deck1', readable: true });
    expect(matchFile(store, 'fp', 'deck1')).toBe('same');
    const fractions = states.flatMap((state) => ('fraction' in state ? [state.fraction] : []));
    expect(fractions).toEqual([...fractions].sort((a, b) => a - b));
  });

  it('keeps the slides from being downloaded when the presenter said so', async () => {
    const { api, job } = setup({ download: false });
    await job().start();
    expect(api.createDeck).toHaveBeenCalledWith(expect.objectContaining({ download: false }));
  });

  it('carries an unfinished upload on when the same file is chosen again', async () => {
    const store = memory();
    rememberUpload(store, 'fp', 'deck1');
    const { api, sent, job, phase } = setup({
      store,
      present: [
        [1, 1280],
        [1, 1920],
        [2, 1280],
      ],
    });
    await job([deck()]).start();
    expect(api.createDeck).not.toHaveBeenCalled();
    expect(sent).toEqual(['2:1920']);
    expect(phase()).toBe('done');
  });

  it('warns about another file, and then replaces every image', async () => {
    const store = memory();
    rememberUpload(store, 'first', 'deck1');
    const { api, sent, job, phase } = setup({ store, present: [[1, 1280]] });
    const upload = job([deck()], deck());
    await upload.start();
    expect(phase()).toBe('different');
    expect(api.listImages).not.toHaveBeenCalled();
    await upload.confirmDifferent();
    expect(sent).toHaveLength(4);
    expect(phase()).toBe('done');
    expect(matchFile(store, 'fp', 'deck1')).toBe('same');
  });

  it('sends everything when it cannot know which file the images came from', async () => {
    const { sent, job } = setup({ present: [[1, 1280]] });
    await job([deck()], deck()).start();
    expect(sent).toHaveLength(4);
  });

  it('keeps the phone layout chosen before, but not the pictures of another file', async () => {
    const store = memory();
    rememberUpload(store, 'first', 'deck1');
    const phone: DeckPhone = { ...reading, layout: 'tiles', palette: 'beach', pictures: [2] };
    const { api, job } = setup({ store, phone });
    const upload = job([deck()], deck());
    await upload.start();
    await upload.confirmDifferent();
    expect(api.putPhone).toHaveBeenCalledWith('deck1', { rev: 5, ...phone, pictures: [] });
  });

  it('finishes even when the words cannot be kept', async () => {
    const { api, states, job } = setup({});
    api.putPhone.mockRejectedValue(new ApiError('too_large', 413));
    await job().start();
    expect(api.finishDeck).toHaveBeenCalledOnce();
    expect(states.at(-1)).toEqual({ phase: 'done', deckId: 'deck1', readable: false });
  });

  it('refuses a file with another number of pages', async () => {
    const { states, job } = setup({ pages: 3 });
    await job([deck()], deck()).start();
    expect(states.at(-1)).toEqual({ phase: 'wrong_pages', file: 3, deck: 2 });
  });

  it('keeps the links the presenter already has', async () => {
    const { api, job } = setup({ links: [link] });
    await job([deck()], deck({ imagesState: 'purged' })).start();
    expect(api.patchDeck).not.toHaveBeenCalled();
  });

  it('retries after a failure without creating a second deck', async () => {
    let fail = true;
    const sent: string[] = [];
    const { api, job, phase } = setup({
      putImage: async (_id, { n, size }) => {
        if (fail && n === 2) throw new ApiError('unavailable', 503);
        sent.push(`${n}:${size}`);
        return { hash: 'h', bytes: 1 };
      },
    });
    const upload = job();
    await upload.start();
    expect(phase()).toBe('failed');
    fail = false;
    await upload.retry();
    expect(phase()).toBe('done');
    expect(api.createDeck).toHaveBeenCalledOnce();
    expect(sent.sort()).toEqual(['1:1280', '1:1920', '2:1280', '2:1920']);
  });

  it('sends everything again when the server says images are missing', async () => {
    const { api, sent, job } = setup({});
    api.finishDeck.mockRejectedValueOnce(new ApiError('images_missing', 409));
    const upload = job();
    await upload.start();
    await upload.retry();
    expect(sent).toHaveLength(8);
  });

  it('takes the new deck away when cancelled', async () => {
    const { api, job, phase, store } = setup({
      putImage: async () => {
        await upload.cancel();
        throw new ApiError('unavailable', 0);
      },
    });
    const upload = job();
    await upload.start();
    expect(phase()).toBe('cancelled');
    expect(api.deleteDeck).toHaveBeenCalledWith('deck1');
    expect(api.deleteDeck).toHaveBeenCalledOnce();
    expect(api.finishDeck).not.toHaveBeenCalled();
    expect(matchFile(store, 'fp', 'deck1')).toBe('unknown');
  });
});
