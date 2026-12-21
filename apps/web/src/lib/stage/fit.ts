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
  run();
  // Resizing the text inside the callback itself would make the observer complain of a loop.
  let frame = 0;
  const resize = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(run);
  });
  resize.observe(box);
  // A change of words, as when the language loads, has to be measured again.
  const changes = new MutationObserver(run);
  changes.observe(text, { childList: true, characterData: true, subtree: true });
  void document.fonts.ready.then(run);
  return () => {
    resize.disconnect();
    cancelAnimationFrame(frame);
    changes.disconnect();
  };
}
