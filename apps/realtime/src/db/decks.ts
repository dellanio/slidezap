/* `decks/{deckId}` and its private documents. Another account's deck does not exist. */
import {
  DEFAULT_REACTIONS,
  LIMITS,
  type Deck,
  type DeckCreateRequest,
  type DeckLink,
  type DeckPatchRequest,
  type DeckPhone,
  type DeckPhoneRequest,
  type DeckPhoneResponse,
  type DeckQuizRequest,
  type DeckQuizResponse,
  type ImagesState,
  type Notes,
  type QuizDeck,
  type SlideImage,
  QUIZ_DEFAULTS,
} from '@slidezap/protocol';
import { HttpError } from '../http/respond.js';
import type { Firestore, StoredDoc } from './client.js';
import { assertActive, toAccount, userPath } from './users.js';
import { millis } from './values.js';
import { purgePath } from './retention.js';

const LIST_MAX = 20;

export const deckPath = (deckId: string) => `decks/${deckId}`;
const linksPath = (deckId: string) => `${deckPath(deckId)}/private/links`;
const notesPath = (deckId: string) => `${deckPath(deckId)}/private/notes`;
const quizPath = (deckId: string) => `${deckPath(deckId)}/private/quiz`;
const phonePath = (deckId: string) => `${deckPath(deckId)}/private/phone`;

function toDeck({ id, data }: StoredDoc): Deck {
  const settings = data['settings'] as DeckPatchRequest['settings'] & object;
  return {
    id,
    title: String(data['title']),
    slideCount: Number(data['slideCount']),
    bytes: Number(data['bytes']),
    imagesState: data['imagesState'] as ImagesState,
    slides: data['slides'] as SlideImage[],
    plannedMinutes: data['plannedMinutes'] as number | null,
    // Older presentations have no answer about downloads: their presenter was never asked.
    settings: { ...settings, download: settings.download ?? false },
    linkCount: Number(data['linkCount']),
    createdAt: millis(data['createdAt']) ?? 0,
    updatedAt: millis(data['updatedAt']) ?? 0,
    lastUsedAt: millis(data['lastUsedAt']),
    rev: Number(data['rev']),
  };
}

/** The deck, when it is there and belongs to `uid`. */
export function ownedDeck(doc: StoredDoc | null, uid: string): Deck {
  if (!doc || doc.data['ownerUid'] !== uid) throw new HttpError('not_found');
  return toDeck(doc);
}

const linksOf = (doc: StoredDoc | null) => (doc?.data['items'] as DeckLink[] | undefined) ?? [];
const notesOf = (doc: StoredDoc | null) => (doc?.data['bySlide'] as Notes | undefined) ?? {};
const revOf = (doc: StoredDoc | null) => Number(doc?.data['rev'] ?? 0);

/** Off and empty until the presenter saves one. */
function quizOf(doc: StoredDoc | null): QuizDeck {
  if (!doc) return { enabled: false, podium: QUIZ_DEFAULTS.podium, rounds: [] };
  const { enabled, podium, rounds } = doc.data as unknown as QuizDeck;
  return { enabled, podium, rounds };
}

function phoneOf(doc: StoredDoc | null): DeckPhone | null {
  if (!doc) return null;
  const { layout, palette, own, slides, pictures } = doc.data as unknown as DeckPhone;
  return { layout, palette, own, slides, pictures };
}

export function deckStore(db: Firestore) {
  async function get(uid: string, deckId: string): Promise<Deck> {
    const [doc = null] = await db.get([deckPath(deckId)]);
    return ownedDeck(doc, uid);
  }

  return {
    get,

    /** Never reads links or notes. */
    async list(uid: string): Promise<Deck[]> {
      const docs = await db.query({
        collection: 'decks',
        where: { field: 'ownerUid', value: uid },
        orderBy: 'updatedAt',
        limit: LIST_MAX,
      });
      return docs.map(toDeck);
    },

    async detail(uid: string, deckId: string) {
      const [doc = null, links = null, notes = null] = await db.get([
        deckPath(deckId),
        linksPath(deckId),
        notesPath(deckId),
      ]);
      const deck = ownedDeck(doc, uid);
      return { deck, links: linksOf(links), notes: notesOf(notes) };
    },

    /** All that a room takes a copy of. */
    async forRoom(uid: string, deckId: string) {
      const [doc = null, links = null, notes = null, quiz = null, phone = null] = await db.get([
        deckPath(deckId),
        linksPath(deckId),
        notesPath(deckId),
        quizPath(deckId),
        phonePath(deckId),
      ]);
      const deck = ownedDeck(doc, uid);
      return {
        deck,
        links: linksOf(links),
        notes: notesOf(notes),
        quiz: quizOf(quiz),
        phone: phoneOf(phone),
      };
    },

    async quiz(uid: string, deckId: string): Promise<DeckQuizResponse> {
      const [doc = null, quiz = null] = await db.get([deckPath(deckId), quizPath(deckId)]);
      const { rev } = ownedDeck(doc, uid);
      return { quiz: quizOf(quiz), rev };
    },

    /** Replaces the quiz. It moves the revision of the deck, as links and notes do. */
    putQuiz(
      uid: string,
      deckId: string,
      { rev, ...quiz }: DeckQuizRequest,
      now: number,
    ): Promise<DeckQuizResponse> {
      return db.transaction(async (tx) => {
        const [doc = null, stored = null] = await tx.get(deckPath(deckId), quizPath(deckId));
        const deck = ownedDeck(doc, uid);
        if (deck.rev !== rev) throw new HttpError('conflict');
        tx.update(deckPath(deckId), { rev: rev + 1, updatedAt: new Date(now) });
        tx.set(quizPath(deckId), { ...quiz, rev: revOf(stored) + 1 });
        return { quiz, rev: rev + 1 };
      });
    },

    async phone(uid: string, deckId: string): Promise<DeckPhoneResponse> {
      const [doc = null, phone = null] = await db.get([deckPath(deckId), phonePath(deckId)]);
      const { rev } = ownedDeck(doc, uid);
      return { phone: phoneOf(phone), rev };
    },

    /** Replaces the phone layout. It moves the revision of the deck, as the quiz does. */
    putPhone(
      uid: string,
      deckId: string,
      { rev, ...phone }: DeckPhoneRequest,
      now: number,
    ): Promise<DeckPhoneResponse> {
      return db.transaction(async (tx) => {
        const [doc = null, stored = null] = await tx.get(deckPath(deckId), phonePath(deckId));
        const deck = ownedDeck(doc, uid);
        if (deck.rev !== rev) throw new HttpError('conflict');
        if (
          [...phone.slides.map(({ n }) => n), ...phone.pictures].some((n) => n > deck.slideCount)
        ) {
          throw new HttpError('invalid_input', 'slide past the end of the presentation');
        }
        tx.update(deckPath(deckId), { rev: rev + 1, updatedAt: new Date(now) });
        tx.set(phonePath(deckId), { ...phone, rev: revOf(stored) + 1 });
        return { phone, rev: rev + 1 };
      });
    },

    create(uid: string, deckId: string, input: DeckCreateRequest, now: number): Promise<Deck> {
      return db.transaction(async (tx) => {
        const [user] = await tx.get(userPath(uid));
        const account = assertActive(user ? toAccount(user) : null);
        if (account.deckCount >= LIMITS.decksPerAccount) throw new HttpError('deck_limit');

        const deck: Deck = {
          id: deckId,
          title: input.title,
          slideCount: input.slideCount,
          bytes: 0,
          imagesState: 'uploading',
          slides: [],
          plannedMinutes: input.plannedMinutes ?? null,
          settings: {
            theme: 'ultravioleta',
            reactions: [...DEFAULT_REACTIONS],
            download: input.download ?? false,
          },
          linkCount: 0,
          createdAt: now,
          updatedAt: now,
          // Not null, so that the cleanup of unused decks can find one never presented.
          lastUsedAt: now,
          rev: 1,
        };
        const { id: _id, ...fields } = deck;
        tx.create(deckPath(deckId), {
          ...fields,
          ownerUid: uid,
          createdAt: new Date(now),
          updatedAt: new Date(now),
          lastUsedAt: new Date(now),
        });
        tx.update(userPath(uid), { deckCount: account.deckCount + 1, rev: account.rev + 1 });
        return deck;
      });
    },

    /** `conflict` when the deck changed since the caller read revision `patch.rev`. */
    patch(uid: string, deckId: string, patch: DeckPatchRequest, now: number): Promise<Deck> {
      return db.transaction(async (tx) => {
        const [doc = null, links = null, notes = null] = await tx.get(
          deckPath(deckId),
          linksPath(deckId),
          notesPath(deckId),
        );
        const deck = ownedDeck(doc, uid);
        if (deck.rev !== patch.rev) throw new HttpError('conflict');

        const changes = {
          title: patch.title ?? deck.title,
          plannedMinutes:
            patch.plannedMinutes === undefined ? deck.plannedMinutes : patch.plannedMinutes,
          settings: { ...deck.settings, ...patch.settings },
          linkCount: patch.links?.length ?? deck.linkCount,
          rev: deck.rev + 1,
        };
        tx.update(deckPath(deckId), { ...changes, updatedAt: new Date(now) });
        if (patch.links) {
          tx.set(linksPath(deckId), { items: patch.links, rev: revOf(links) + 1 });
        }
        if (patch.notes) {
          tx.set(notesPath(deckId), { bySlide: patch.notes, rev: revOf(notes) + 1 });
        }
        return { ...deck, ...changes, updatedAt: now };
      });
    },

    /** `conflict` while a live talk uses the deck. */
    remove(uid: string, deckId: string, now: number): Promise<void> {
      return db.transaction(async (tx) => {
        const [user, doc = null] = await tx.get(userPath(uid), deckPath(deckId));
        const account = assertActive(user ? toAccount(user) : null);
        ownedDeck(doc, uid);
        if (account.liveRoomId) {
          const [room] = await tx.get(`rooms/${account.liveRoomId}`);
          if (room?.data['deckId'] === deckId && room.data['status'] === 'live') {
            throw new HttpError('conflict', 'a live room is using this presentation');
          }
        }
        for (const path of [linksPath, notesPath, quizPath, phonePath]) tx.delete(path(deckId));
        tx.delete(deckPath(deckId));
        // In the same step, so the images cannot be forgotten.
        tx.set(purgePath(deckId), { ownerUid: uid, createdAt: new Date(now) });
        tx.update(userPath(uid), {
          deckCount: Math.max(0, account.deckCount - 1),
          rev: account.rev + 1,
        });
      });
    },

    /**
     * Takes a finished or purged deck back to `uploading`, so its PDF can be sent again. Links
     * and notes stay. `conflict` while a live talk uses the deck.
     */
    reopen(uid: string, deckId: string, now: number): Promise<void> {
      return db.transaction(async (tx) => {
        const [user, doc = null] = await tx.get(userPath(uid), deckPath(deckId));
        const account = assertActive(user ? toAccount(user) : null);
        const deck = ownedDeck(doc, uid);
        if (deck.imagesState === 'uploading') return;
        if (account.liveRoomId) {
          const [room] = await tx.get(`rooms/${account.liveRoomId}`);
          if (room?.data['deckId'] === deckId && room.data['status'] === 'live') {
            throw new HttpError('conflict', 'a live room is using this presentation');
          }
        }
        tx.update(deckPath(deckId), {
          imagesState: 'uploading',
          slides: [],
          bytes: 0,
          updatedAt: new Date(now),
          lastUsedAt: new Date(now),
          rev: deck.rev + 1,
        });
      });
    },

    /** Records the slides of a deck whose images are all stored. */
    finish(
      uid: string,
      deckId: string,
      slides: SlideImage[],
      bytes: number,
      now: number,
    ): Promise<Deck> {
      return db.transaction(async (tx) => {
        const [doc = null] = await tx.get(deckPath(deckId));
        const deck = ownedDeck(doc, uid);
        const changes = { slides, bytes, imagesState: 'ready' as const, rev: deck.rev + 1 };
        const at = new Date(now);
        tx.update(deckPath(deckId), { ...changes, updatedAt: at, lastUsedAt: at });
        return { ...deck, ...changes, updatedAt: now, lastUsedAt: now };
      });
    },
  };
}
