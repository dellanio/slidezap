/** Every guide, for the build and the tests. A page imports only its own. */
import type { Guide } from './guide.ts';
import { interactiveSlides } from './interactiveSlides.ts';
import { livePoll } from './livePoll.ts';
import { mentimeter } from './mentimeter.ts';
import { phoneSlides } from './phoneSlides.ts';
import { presentPdf } from './presentPdf.ts';

export const ALL_GUIDES: readonly Guide[] = [
  presentPdf,
  interactiveSlides,
  livePoll,
  mentimeter,
  phoneSlides,
];
