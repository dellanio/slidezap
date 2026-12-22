/**
 * What an app shows for the link of a room. The build writes it into the page (`scripts/card.ts`),
 * so none of it weighs on the phones, and the home page draws the same card. Two lines of an app
 * fit about 80 characters.
 */
const ptBR = {
  /** An open room shows the title of its talk instead. */
  title: 'Palestra · SlideZap',
  description: 'Acompanhe a palestra pelo celular, sem criar conta.',
};

export type Messages = typeof ptBR;
export default ptBR;
