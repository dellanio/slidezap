import type { RoomPhone } from './phone.js';
import type {
  PresenterState,
  PublicLink,
  PublicSlide,
  PublicState,
  Role,
  RoomDeck,
  RoomState,
  SlideImage,
  StageState,
  ViewByRole,
} from './types.js';

/*
 * Every view is spelled out field by field: a list of what may leave the room. Never spread
 * `state` or `deck` here, or a field added later would reach the audience on its own.
 */

function publicSlide(slide: SlideImage, state: RoomState, phone?: RoomPhone): PublicSlide {
  const hidden =
    state.blackout ||
    state.withheld.includes(slide.n) ||
    (!state.shareOn && slide.n === state.slide);
  // The words of a slide are withheld with its image.
  const content = hidden ? undefined : phone?.slides[slide.n];
  return {
    n: slide.n,
    title: slide.title,
    w: slide.w,
    h: slide.h,
    h1280: hidden ? null : slide.h1280,
    h1920: hidden ? null : slide.h1920,
    ...(content && { phone: content }),
  };
}

function publicLink({ id, slide, label, url }: PublicLink): PublicLink {
  return { id, slide, label, url };
}

function slideImage({ n, title, w, h, h1280, h1920 }: SlideImage): SlideImage {
  return { n, title, w, h, h1280, h1920 };
}

function publicView(state: RoomState, deck: RoomDeck, phone?: RoomPhone): PublicState {
  const released = (n: number) => n <= state.maxSlideReached;
  const { poll } = state;
  return {
    status: state.status,
    code: state.code,
    deckId: deck.deckId,
    title: deck.title,
    author: deck.author,
    theme: deck.theme,
    reactions: [...deck.reactions],
    slide: state.slide,
    maxSlideReached: state.maxSlideReached,
    shareOn: state.shareOn,
    blackout: state.blackout,
    slides: deck.slides.filter((s) => released(s.n)).map((s) => publicSlide(s, state, phone)),
    links: deck.links.filter((l) => released(l.slide)).map(publicLink),
    poll: poll && {
      id: poll.id,
      slide: poll.slide,
      open: poll.open,
      up: poll.up,
      down: poll.down,
    },
    linksUntil: state.linksUntil,
    ...(phone && { phone: { layout: phone.layout, colors: phone.colors } }),
  };
}

/**
 * The only view that carries the phone layout and the permission to download: the big screen and
 * the control never use them.
 */
function audienceView(state: RoomState, deck: RoomDeck): PublicState {
  return {
    ...publicView(state, deck, deck.phone),
    ...(state.status === 'ended' && deck.download && { download: true }),
  };
}

function stageView(state: RoomState, deck: RoomDeck): StageState {
  return {
    ...publicView(state, deck),
    qrExpanded: state.qrExpanded,
    startedAt: state.startedAt,
    timerStartedAt: state.timerStartedAt,
    plannedMinutes: deck.plannedMinutes,
    publicUrl: state.publicUrl,
    totalSlides: state.totalSlides,
    deckImages: deck.slides.map(slideImage),
  };
}

function presenterView(state: RoomState, deck: RoomDeck): PresenterState {
  return { ...stageView(state, deck), notesBySlide: { ...deck.notes } };
}

const VIEWS: { [R in Role]: (state: RoomState, deck: RoomDeck) => ViewByRole[R] } = {
  audience: audienceView,
  screen: stageView,
  remote: presenterView,
};

export function viewFor<R extends Role>(role: R, state: RoomState, deck: RoomDeck): ViewByRole[R] {
  return VIEWS[role](state, deck);
}
