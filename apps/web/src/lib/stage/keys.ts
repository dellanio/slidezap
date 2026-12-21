/** Keyboard and USB clicker keys of the big screen. */
export type StageAction = 'next' | 'prev' | 'first' | 'last' | 'blackout' | 'timerReset';
/** Full screen and theme belong to this computer alone: the room never hears of them. */
export type KeyAction = StageAction | 'fullscreen' | 'theme';

const KEYS: Record<string, KeyAction> = {
  ArrowRight: 'next',
  ' ': 'next',
  PageDown: 'next',
  ArrowLeft: 'prev',
  PageUp: 'prev',
  Home: 'first',
  End: 'last',
  b: 'blackout',
  '.': 'blackout',
  f: 'fullscreen',
  r: 'timerReset',
  t: 'theme',
};

export type KeyPress = Pick<
  KeyboardEvent,
  'key' | 'repeat' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'
>;

/** A held key does not fire again, and combinations belong to the browser. */
export function keyAction(event: KeyPress): KeyAction | null {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
    return null;
  }
  // Single letters are lower-cased, for when Caps Lock is on.
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  return Object.hasOwn(KEYS, key) ? (KEYS[key] ?? null) : null;
}
