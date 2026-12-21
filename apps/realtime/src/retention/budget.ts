/*
 * One invocation of the free plan may send 50 calls out and has little CPU, so long work is
 * cut into items and stops while there is still room for one more.
 */
export interface Limits {
  items: number;
  /** Calls to the database, retries included. */
  requests: number;
}

export class Budget {
  #spent = 0;
  readonly #limits: Limits;
  readonly #requests: () => number;

  constructor(limits: Limits, requests: () => number) {
    this.#limits = limits;
    this.#requests = requests;
  }

  get itemsLeft(): number {
    return Math.max(0, this.#limits.items - this.#spent);
  }

  /** True when there is an item left and `requests` more calls still fit. */
  fits(requests: number): boolean {
    return this.itemsLeft > 0 && this.#requests() + requests <= this.#limits.requests;
  }

  spend(items = 1): void {
    this.#spent += items;
  }
}
