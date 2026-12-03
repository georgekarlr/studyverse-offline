import {
  prepareCandidateAssetBytes,
  type AssetBudget,
  type CandidateAssetInput,
  type PreparedCandidateAsset,
} from '../engine/runtime/assetPreflight';

// P05 storage experiment only. This is NOT wired to the live repository or
// used as a committed game/SQLite transaction. Browser validation is required
// before choosing this or another storage backend for production assets.
export interface AssetProjectScope {
  readonly owner: string;
  readonly moduleId: string;
}
export interface AssetRevision {
  readonly revision: string;
  readonly assets: readonly PreparedCandidateAsset[];
}
export interface AssetRevisionBackend {
  read(scope: AssetProjectScope): Promise<AssetRevision | null>;
  compareAndSwap(scope: AssetProjectScope, expected: string | null, next: AssetRevision | null): Promise<boolean>;
}

function assertScope(scope: AssetProjectScope): void {
  for (const value of [scope.owner, scope.moduleId]) {
    if (typeof value !== 'string' || !value || value !== value.trim() || value.length > 256 ||
        /[\u0000-\u001f\u007f]/u.test(value)) throw new Error('Invalid asset project scope.');
  }
}
function copyScope(scope: AssetProjectScope): AssetProjectScope {
  assertScope(scope);
  return Object.freeze({ owner: scope.owner, moduleId: scope.moduleId });
}
function scopeKey(scope: AssetProjectScope): [string, string] {
  assertScope(scope);
  return [scope.owner, scope.moduleId];
}
function cloneRevision(value: AssetRevision | null): AssetRevision | null {
  if (!value) return null;
  return {
    revision: value.revision,
    assets: value.assets.map(({ descriptor, bytes }) => ({
      descriptor: { ...descriptor },
      bytes: Uint8Array.from(bytes),
    })),
  };
}

/** Reference implementation with the same CAS contract as IndexedDB. */
export class MemoryAssetRevisionBackend implements AssetRevisionBackend {
  private readonly records = new Map<string, AssetRevision>();

  async read(scope: AssetProjectScope): Promise<AssetRevision | null> {
    return cloneRevision(this.records.get(JSON.stringify(scopeKey(scope))) ?? null);
  }
  async compareAndSwap(scope: AssetProjectScope, expected: string | null, next: AssetRevision | null): Promise<boolean> {
    const key = JSON.stringify(scopeKey(scope));
    const current = this.records.get(key);
    if ((current?.revision ?? null) !== expected) return false;
    const snapshot = cloneRevision(next);
    if (snapshot) this.records.set(key, snapshot);
    else this.records.delete(key);
    return true;
  }
}

/**
 * Prototype browser store. One complete revision per project; bytes and
 * descriptors replace together in one read/write transaction. No live app
 * database upgrade or cross-store atomicity claim. Only open when explicitly
 * invoked by an isolated experiment, not at app startup.
 */
export class IndexedDbAssetRevisionBackend implements AssetRevisionBackend {
  private static readonly STORE = 'project_revisions';

  constructor(private readonly databaseName: string) {
    if (!databaseName.startsWith('studyverse_p05_asset_experiment_') ||
        databaseName.length <= 'studyverse_p05_asset_experiment_'.length) {
      throw new Error('Use a dedicated P05 experiment database.');
    }
  }
  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB is unavailable.'));
        return;
      }
      const request = indexedDB.open(this.databaseName, 1);
      let blocked = false;
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(IndexedDbAssetRevisionBackend.STORE)) {
          request.result.createObjectStore(IndexedDbAssetRevisionBackend.STORE);
        }
      };
      request.onblocked = () => {
        blocked = true;
        reject(new Error('Asset experiment database is blocked.'));
      };
      request.onerror = () => reject(request.error ?? new Error('Cannot open asset experiment database.'));
      request.onsuccess = () => {
        if (blocked) { request.result.close(); return; }
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
    });
  }

  async read(scope: AssetProjectScope): Promise<AssetRevision | null> {
    const key = scopeKey(scope);
    const db = await this.open();
    try {
      return await new Promise<AssetRevision | null>((resolve, reject) => {
        const tx = db.transaction(IndexedDbAssetRevisionBackend.STORE, 'readonly');
        const request = tx.objectStore(IndexedDbAssetRevisionBackend.STORE).get(key);
        tx.oncomplete = () => resolve(cloneRevision((request.result as AssetRevision | undefined) ?? null));
        tx.onabort = () => reject(tx.error ?? request.error ?? new Error('Asset read aborted.'));
        // Let IndexedDB abort on request errors; resolve only after completion.
      });
    } finally { db.close(); }
  }

  async compareAndSwap(scope: AssetProjectScope, expected: string | null, next: AssetRevision | null): Promise<boolean> {
    const key = scopeKey(scope);
    const snapshot = cloneRevision(next);
    const db = await this.open();
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction(IndexedDbAssetRevisionBackend.STORE, 'readwrite');
        const store = tx.objectStore(IndexedDbAssetRevisionBackend.STORE);
        const request = store.get(key);
        let changed = false;
        let failure: unknown;
        tx.oncomplete = () => resolve(changed);
        tx.onabort = () => reject(failure ?? tx.error ?? new Error('Asset replacement aborted.'));
        request.onsuccess = () => {
          const current = request.result as AssetRevision | undefined;
          if ((current?.revision ?? null) !== expected) return;
          try {
            if (snapshot) store.put(snapshot, key);
            else store.delete(key);
            changed = true;
          } catch (error) {
            failure = error;
            tx.abort();
          }
        };
      });
    } finally { db.close(); }
  }
}

/**
 * Bind the trusted owner once; callers may select modules, never another
 * owner's namespace. The caller must supply the authenticated owner and
 * verified budget before this can be wired into the live workspace.
 */
export class ScopedAssetRevisionStore {
  private readonly owner: string;

  constructor(owner: string, private readonly backend: AssetRevisionBackend) {
    this.owner = copyScope({ owner, moduleId: 'scope-check' }).owner;
  }
  private scope(moduleId: string): AssetProjectScope {
    return copyScope({ owner: this.owner, moduleId });
  }
  async read(moduleId: string): Promise<AssetRevision | null> {
    return this.backend.read(this.scope(moduleId));
  }
  async replace(
    moduleId: string, expected: string | null, inputs: readonly CandidateAssetInput[],
    textPaths: readonly string[], budget: AssetBudget
  ): Promise<AssetRevision> {
    const scope = this.scope(moduleId);
    const assets = await prepareCandidateAssetBytes(inputs, textPaths, budget);
    const next = { revision: crypto.randomUUID(), assets };
    if (!await this.backend.compareAndSwap(scope, expected, next)) {
      throw new Error('The asset revision changed. Reopen the project before saving.');
    }
    return cloneRevision(next)!;
  }
  async remove(moduleId: string, expected: string): Promise<void> {
    if (!expected) throw new Error('An existing asset revision is required.');
    if (!await this.backend.compareAndSwap(this.scope(moduleId), expected, null)) {
      throw new Error('The asset revision changed. Reopen the project before removing assets.');
    }
  }
}
