/** One immutable HTML document per launch. Only the parser that validated the
 * exact input can reuse it. The controller, token and guest stay per mount. */
export class RunnableLaunch {
  #document?: { html: string; parse: (html: string) => unknown; value: unknown };

  read<T>(html: string, parse: (html: string) => T): T {
    if (!this.#document) {
      const value = parse(html);
      this.#document = { html, parse, value };
      return value;
    }
    if (this.#document.html !== html || this.#document.parse !== parse) {
      throw Error('The compiled game changed. Reopen the game.');
    }
    // Parser identity above fixes the result type for this launch.
    return this.#document.value as T;
  }
}
