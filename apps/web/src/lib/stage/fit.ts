/**
 * Attachment for a box with one child: shrinks the text of the child until it fits the box.
 * Without the condensed font the same words are far wider.
 */
export function fit(box: HTMLElement): () => void {
  const text = box.firstElementChild;
  if (!(text instanceof HTMLElement)) return () => {};
  const run = () => {
    text.style.fontSize = '';
    let size = Number.parseFloat(getComputedStyle(text).fontSize);
    for (let step = 0; step < 40; step += 1) {
      const wide = text.scrollWidth > box.clientWidth + 1;
      const tall = text.offsetHeight > box.clientHeight + 1;
      if (!wide && !tall) return;
      size *= 0.94;
      text.style.fontSize = `${size}px`;
    }
  };
  const resize = new ResizeObserver(run);
  resize.observe(box);
  // A change of words, as when the language loads, has to be measured again.
  const changes = new MutationObserver(run);
  changes.observe(text, { childList: true, characterData: true, subtree: true });
  void document.fonts.ready.then(run);
  return () => {
    resize.disconnect();
    changes.disconnect();
  };
}
