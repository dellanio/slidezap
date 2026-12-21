/**
 * Reading starts over when the images have to be encoded again at a lower quality. The bar holds
 * where it was instead of jumping back, and the message says what is happening.
 */
export class ReadProgress {
  #high = 0;
  #last = 0;
  #adjusting = false;

  update(done: number, total: number): { adjusting: boolean; share: number } {
    if (done < this.#last) this.#adjusting = true;
    this.#last = done;
    this.#high = Math.max(this.#high, total > 0 ? Math.min(done / total, 1) : 0);
    return { adjusting: this.#adjusting, share: this.#high };
  }
}
