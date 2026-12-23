/** What the editor holds while a presentation is being changed. */
import {
  LIMITS,
  REACTION_KINDS,
  type Deck,
  type DeckLink,
  type DeckPatchRequest,
  type Notes,
  type ReactionKind,
  type Theme,
} from '@slidezap/protocol';

export interface DeckDraft {
  title: string;
  /** As typed; empty means no planned length. */
  minutes: string;
  theme: Theme;
  reactions: ReactionKind[];
  /** The audience may take the slides away after the talk. */
  download: boolean;
  links: DeckLink[];
  notes: Notes;
}

export type DraftProblem = 'title' | 'minutes' | 'reactions';

export function draftOf(deck: Deck, links: DeckLink[], notes: Notes): DeckDraft {
  return {
    title: deck.title,
    minutes: deck.plannedMinutes === null ? '' : String(deck.plannedMinutes),
    theme: deck.settings.theme,
    reactions: ordered(deck.settings.reactions),
    download: deck.settings.download,
    links: links.map((link) => ({ ...link })),
    notes: { ...notes },
  };
}

export const ordered = (reactions: readonly ReactionKind[]) =>
  REACTION_KINDS.filter((kind) => reactions.includes(kind));

function parseMinutes(minutes: string): number | null | undefined {
  const text = minutes.trim();
  if (text === '') return null;
  if (!/^\d{1,3}$/.test(text)) return undefined;
  const value = Number(text);
  return value >= 1 && value <= LIMITS.plannedMinutes ? value : undefined;
}

export function draftProblems(draft: DeckDraft): DraftProblem[] {
  const problems: DraftProblem[] = [];
  if (draft.title.trim() === '') problems.push('title');
  if (parseMinutes(draft.minutes) === undefined) problems.push('minutes');
  if (draft.reactions.length < 1) problems.push('reactions');
  return problems;
}

const sameLink = (a: DeckLink, b: DeckLink) =>
  a.slide === b.slide && a.label === b.label && a.url === b.url && a.active === b.active;

const sameLinks = (a: DeckLink[], b: DeckLink[]) =>
  a.length === b.length &&
  a.every((link, i) => link.id === b[i]?.id && sameLink(link, b[i] as DeckLink));

/** Without empty notes, so that clearing a note that never existed changes nothing. */
const written = (notes: Notes): [string, string][] =>
  Object.entries(notes)
    .filter(([, text]) => text !== '')
    .sort(([a], [b]) => Number(a) - Number(b));

const sameNotes = (a: Notes, b: Notes) => JSON.stringify(written(a)) === JSON.stringify(written(b));

/** The fields that changed, ready for `PATCH`; null when nothing did. */
export function patchOf(base: DeckDraft, draft: DeckDraft): Omit<DeckPatchRequest, 'rev'> | null {
  const patch: Omit<DeckPatchRequest, 'rev'> = {};
  if (draft.title.trim() !== base.title) patch.title = draft.title.trim();
  if (draft.minutes.trim() !== base.minutes) {
    patch.plannedMinutes = parseMinutes(draft.minutes) ?? null;
  }
  if (
    draft.theme !== base.theme ||
    draft.reactions.join() !== base.reactions.join() ||
    draft.download !== base.download
  ) {
    const { theme, download } = draft;
    patch.settings = { theme, reactions: ordered(draft.reactions), download };
  }
  if (!sameLinks(base.links, draft.links)) patch.links = draft.links;
  if (!sameNotes(base.notes, draft.notes)) patch.notes = Object.fromEntries(written(draft.notes));
  return Object.keys(patch).length > 0 ? patch : null;
}

/**
 * Puts what the presenter changed since `base` on top of the newer version `next`: nothing typed
 * is lost, and what was not touched follows the server.
 */
export function rebase(base: DeckDraft, draft: DeckDraft, next: DeckDraft): DeckDraft {
  const pick = <T>(before: T, mine: T, theirs: T): T => (mine === before ? theirs : mine);

  const before = new Map(base.links.map((link) => [link.id, link]));
  const mine = new Map(draft.links.map((link) => [link.id, link]));
  const theirs = new Set(next.links.map((link) => link.id));
  const links: DeckLink[] = [];
  for (const link of next.links) {
    const old = before.get(link.id);
    const local = mine.get(link.id);
    // Removed here.
    if (old && !local) continue;
    if (local && (!old || !sameLink(old, local))) links.push(local);
    else links.push(link);
  }
  for (const link of draft.links) {
    if (theirs.has(link.id)) continue;
    const old = before.get(link.id);
    // Added here, or changed here and removed there.
    if (!old || !sameLink(old, link)) links.push(link);
  }

  const notes: Notes = {};
  for (const slide of new Set([...Object.keys(next.notes), ...Object.keys(draft.notes)])) {
    const text = pick(base.notes[slide] ?? '', draft.notes[slide] ?? '', next.notes[slide] ?? '');
    if (text !== '') notes[slide] = text;
  }

  return {
    title: pick(base.title, draft.title, next.title),
    minutes: pick(base.minutes, draft.minutes, next.minutes),
    theme: pick(base.theme, draft.theme, next.theme),
    reactions: draft.reactions.join() === base.reactions.join() ? next.reactions : draft.reactions,
    download: pick(base.download, draft.download, next.download),
    links,
    notes,
  };
}
