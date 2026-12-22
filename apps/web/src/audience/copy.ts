/**
 * False when the browser would not put it on the clipboard (no API, as on a page without TLS or
 * inside some apps, or a refusal): the page then shows the text to be selected by hand.
 */
export async function copyText(
  text: string,
  clipboard: Pick<Clipboard, 'writeText'> | undefined = globalThis.navigator?.clipboard,
): Promise<boolean> {
  if (!clipboard) return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** For a field that has to be copied by hand: it arrives already selected. */
export function selectAll(field: HTMLInputElement | HTMLTextAreaElement): void {
  field.focus();
  field.select();
}
