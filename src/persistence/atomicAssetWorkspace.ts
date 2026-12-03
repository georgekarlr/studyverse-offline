import type { SqlJsStatic } from 'sql.js';
import { prepareCandidateAssetBytes, type AssetBudget, type CandidateAssetInput } from '../engine/runtime/assetPreflight';
import type { AssetRevision } from './assetRevisionStore';

// Isolated P05 experiment. Never opens the existing account/library database.
export const WORKSPACE_EXPERIMENT_PREFIX = 'studyverse_p05_workspace_experiment_';
export const WORKSPACE_SNAPSHOT_STORE = 'workspace_snapshots';
export const WORKSPACE_ASSET_STORE = 'project_revisions';

export interface WorkspaceSnapshot {
  readonly revision: string;
  readonly sqliteBytes: Uint8Array;
}
export interface WorkspaceRead {
  readonly snapshot: WorkspaceSnapshot | null;
  readonly assets: AssetRevision | null;
}
export interface AtomicWorkspaceBackend {
  read(owner: string, moduleId: string): Promise<WorkspaceRead>;
  compareAndSwap(owner: string, moduleId: string, expected: string | null, next: WorkspaceSnapshot, assets: AssetRevision | null): Promise<boolean>;
}

function assertKey(value: string): void {
  if (typeof value !== 'string' || !value || value.length > 256 || value !== value.trim() ||
      /[\u0000-\u001f\u007f]/u.test(value)) throw new Error('Invalid workspace key.');
}

function copySnapshot(value: WorkspaceSnapshot | null): WorkspaceSnapshot | null {
  return value && { revision: value.revision, sqliteBytes: Uint8Array.from(value.sqliteBytes) };
}
function copyAssets(value: AssetRevision | null): AssetRevision | null {
  return value && { revision: value.revision, assets: value.assets.map(({descriptor, bytes}) => ({
    descriptor: {...descriptor}, bytes: Uint8Array.from(bytes),
  })) };
}

export class MemoryAtomicWorkspaceBackend implements AtomicWorkspaceBackend {
  private readonly owners = new Map<string, { snapshot: WorkspaceSnapshot; projects: Map<string, AssetRevision> }>();

  async read(owner: string, moduleId: string): Promise<WorkspaceRead> {
    assertKey(owner); assertKey(moduleId);
    const current = this.owners.get(owner);
    return { snapshot: copySnapshot(current?.snapshot ?? null), assets: copyAssets(current?.projects.get(moduleId) ?? null) };
  }

  async compareAndSwap(owner: string, moduleId: string, expected: string | null, next: WorkspaceSnapshot, assets: AssetRevision | null): Promise<boolean> {
    assertKey(owner); assertKey(moduleId);
    const current = this.owners.get(owner);
    if ((current?.snapshot.revision ?? null) !== expected) return false;
    const projects = new Map(current?.projects);
    const prepared = copyAssets(assets);
    if (prepared) projects.set(moduleId, prepared);
    else projects.delete(moduleId);
    // All cloning and validation precede the single in-memory publication.
    this.owners.set(owner, {snapshot: copySnapshot(next)!, projects});
    return true;
  }
}

export class IndexedDbAtomicWorkspaceBackend implements AtomicWorkspaceBackend {
  constructor(private readonly databaseName: string) {
    if (!databaseName.startsWith(WORKSPACE_EXPERIMENT_PREFIX) || databaseName.length === WORKSPACE_EXPERIMENT_PREFIX.length) {
      throw new Error('A dedicated workspace experiment database is required.');
    }
  }
  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB unavailable.')); return; }
      const req = indexedDB.open(this.databaseName, 1);
      let blocked = false;
      req.onupgradeneeded = () => {
        for (const name of [WORKSPACE_SNAPSHOT_STORE, WORKSPACE_ASSET_STORE]) {
          if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name);
        }
      };
      req.onblocked = () => { blocked = true; reject(new Error('Workspace experiment database blocked.')); };
      req.onerror = () => reject(req.error ?? new Error('Workspace database open failed.'));
      req.onsuccess = () => {
        if (blocked) { req.result.close(); return; }
        const db = req.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
    });
  }
  async read(owner: string, moduleId: string): Promise<WorkspaceRead> {
    assertKey(owner); assertKey(moduleId);
    const db = await this.open();
    try {
      return await new Promise<WorkspaceRead>((resolve, reject) => {
        const tx = db.transaction([WORKSPACE_SNAPSHOT_STORE, WORKSPACE_ASSET_STORE], 'readonly');
        const meta = tx.objectStore(WORKSPACE_SNAPSHOT_STORE).get(owner);
        const assets = tx.objectStore(WORKSPACE_ASSET_STORE).get([owner, moduleId]);
        tx.oncomplete = () => {
          try {
            resolve({snapshot:copySnapshot(meta.result ?? null), assets:copyAssets(assets.result ?? null)});
          } catch (error) { reject(error); }
        };
        tx.onabort = () => reject(tx.error ?? new Error('Workspace read aborted.'));
      });
    } finally { db.close(); }
  }
  async compareAndSwap(owner: string, moduleId: string, expected: string | null, next: WorkspaceSnapshot, assets: AssetRevision | null): Promise<boolean> {
    assertKey(owner); assertKey(moduleId);
    const snapshot = copySnapshot(next)!;
    const revision = copyAssets(assets);
    const db = await this.open();
    try {
      return await new Promise<boolean>((resolve, reject) => {
        // A single transaction serializes competing tabs/owners and guarantees
        // the snapshot and binary changes cannot independently commit.
        const tx = db.transaction([WORKSPACE_SNAPSHOT_STORE, WORKSPACE_ASSET_STORE], 'readwrite');
        const meta = tx.objectStore(WORKSPACE_SNAPSHOT_STORE);
        const projects = tx.objectStore(WORKSPACE_ASSET_STORE);
        const req = meta.get(owner);
        let changed = false;
        let failure: unknown;
        tx.oncomplete = () => resolve(changed);
        tx.onabort = () => reject(failure ?? tx.error ?? new Error('Workspace commit aborted.'));
        req.onsuccess = () => {
          if ((req.result?.revision ?? null) !== expected) return;
          try {
            meta.put(snapshot, owner);
            if (revision) projects.put(revision, [owner, moduleId]);
            else projects.delete([owner, moduleId]);
            changed = true;
          } catch (error) { failure = error; tx.abort(); }
        };
      });
    } finally { db.close(); }
  }
}

/**
 * Stage against a fresh SQL.js database, not the currently open library.
 * Its experimental reference table exists only in this disposable snapshot.
 * Never install a new revision into memory until durable CAS succeeds.
 */
export class AtomicAssetWorkspaceExperiment {
  constructor(private readonly owner: string, private readonly sql: SqlJsStatic, private readonly backend: AtomicWorkspaceBackend) {
    assertKey(owner);
  }

  private checkReference(state: WorkspaceRead, moduleId: string): void {
    if (!state.snapshot) {
      if (state.assets) throw new Error('Asset revision has no workspace snapshot.');
      return;
    }
    const db = new this.sql.Database(state.snapshot.sqliteBytes);
    try {
      const rows = db.exec('SELECT revision FROM p05_asset_refs WHERE module_id = ?', [moduleId]);
      const ref = rows[0]?.values[0]?.[0] ?? null;
      if (ref !== (state.assets?.revision ?? null)) throw new Error('Workspace and asset revision mismatch.');
    } finally { db.close(); }
  }

  async read(moduleId: string): Promise<WorkspaceRead> {
    assertKey(moduleId);
    const state = await this.backend.read(this.owner, moduleId);
    this.checkReference(state, moduleId);
    return state;
  }

  private async commit(moduleId: string, expected: string | null, assets: AssetRevision | null): Promise<WorkspaceRead> {
    const current = await this.read(moduleId);
    if ((current.snapshot?.revision ?? null) !== expected) throw new Error('Workspace revision changed. Reopen before saving.');
    const db = current.snapshot ? new this.sql.Database(current.snapshot.sqliteBytes) : new this.sql.Database();
    let next: WorkspaceSnapshot;
    try {
      db.run('PRAGMA foreign_keys = ON; CREATE TABLE IF NOT EXISTS p05_asset_refs (module_id TEXT PRIMARY KEY, revision TEXT NOT NULL);');
      if (assets) db.run('INSERT OR REPLACE INTO p05_asset_refs (module_id, revision) VALUES (?, ?)', [moduleId, assets.revision]);
      else db.run('DELETE FROM p05_asset_refs WHERE module_id = ?', [moduleId]);
      next = {revision: crypto.randomUUID(), sqliteBytes: db.export()};
    } finally { db.close(); }
    if (!await this.backend.compareAndSwap(this.owner, moduleId, expected, next, assets)) {
      throw new Error('Workspace revision changed. Reopen before saving.');
    }
    return {snapshot:copySnapshot(next), assets:copyAssets(assets)};
  }

  async replace(moduleId: string, expected: string | null, inputs: readonly CandidateAssetInput[], textPaths: readonly string[], budget: AssetBudget): Promise<WorkspaceRead> {
    assertKey(moduleId);
    const assets = await prepareCandidateAssetBytes(inputs, textPaths, budget);
    return this.commit(moduleId, expected, {revision:crypto.randomUUID(), assets});
  }

  async remove(moduleId: string, expected: string): Promise<WorkspaceRead> {
    assertKey(moduleId);
    assertKey(expected);
    return this.commit(moduleId, expected, null);
  }
}
