/*
 * A short list of offensive words in Portuguese and English, kept on the server so that the
 * phones never download it. All lower case and without accents. It is a basic filter.
 */

/** Refused only as a whole word, or with a plural `s`: many ordinary words contain them. */
export const WHOLE_WORDS: ReadonlySet<string> = new Set([
  // Portuguese
  'arrombada',
  'arrombado',
  'babaca',
  'bicha',
  'boceta',
  'boquete',
  'bosta',
  'corno',
  'cu',
  'cuzao',
  'desgracado',
  'estuprador',
  'estupro',
  'fdp',
  'foda',
  'fodase',
  'foder',
  'fuder',
  'merda',
  'piroca',
  'porra',
  'pqp',
  'puta',
  'puto',
  'tnc',
  'vadia',
  'vagabunda',
  'viado',
  'vsf',
  'xoxota',
  // English
  'ass',
  'asshole',
  'bastard',
  'bitch',
  'cock',
  'cunt',
  'dick',
  'fag',
  'faggot',
  'nazi',
  'nazista',
  'penis',
  'porn',
  'pussy',
  'rape',
  'rapist',
  'retard',
  'retardado',
  'shit',
  'slut',
  'vagina',
  'whore',
  // Both
  'hitler',
]);

/** Refused anywhere inside a word: no ordinary word contains them. */
export const FRAGMENTS: readonly string[] = [
  'buceta',
  'caralho',
  'fuck',
  'nigga',
  'nigger',
  'punheta',
];
