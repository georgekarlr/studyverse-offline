import type { GameModuleRecord } from '../../types/study';

// The large strings are immutable. Snapshot mutable metadata and file records
// without copying the document or serializing source text for comparison.
export function snapshotLaunchModule(module: GameModuleRecord): GameModuleRecord {
  const { compiled_html, portable_package, source_code, files, ...metadata } = module;
  return {
    ...module, ...structuredClone(metadata),
    files: files?.map(file => ({ ...file })),
  };
}

export function sameLaunchModule(saved: GameModuleRecord, selected: GameModuleRecord): boolean {
  const { compiled_html, portable_package, source_code, files, ...metadata } = saved;
  const { compiled_html: html, portable_package: pkg, source_code: code, files: selectedFiles, ...other } = selected;
  return compiled_html === html && portable_package === pkg && source_code === code &&
    files?.length === selectedFiles?.length &&
    (!files || files.every((file, i) =>
      file.path === selectedFiles?.[i]?.path && file.content === selectedFiles[i].content)) &&
    JSON.stringify(metadata) === JSON.stringify(other);
}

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
