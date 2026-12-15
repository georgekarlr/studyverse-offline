import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import { runMigrations } from './migrations';
import { assertOrdinaryBackupAssetIdentity, assertOrdinaryBackupStorage } from '../marketplace/ordinaryStorageBoundary';
import type { AssetRevision } from './assetRevisionStore';
import { assetReferenceSignature, copyAssetRevision, getAssetReference, projectAssetKey, readAssetRevision, type ProjectAssetMutation } from './projectAssetRecords';
import { prepareCandidateAssetBytes, validateAssetPath, type AssetBudget, type CandidateAssetInput } from '../engine/runtime/assetPreflight';
import { encodeAssetBackupEntries } from '../engine/runtime/assetBackupEntries';
import { assertAssetLibraryLimits, assertLibraryAssetTotals, serializeAssetLibraryBackup, decodeAssetLibraryBackup, type AssetLibraryBackupLimits, type AssetBackupProject, type RestoredAssetProject } from '../engine/runtime/assetLibraryBackup';

import type { FullLibraryBackup } from '../types/study';
import {serializeSaveLibraryBackup,type SaveLibraryRecords} from '../engine/runtime/gameSaveLibraryBackup';
export interface StagedAssetBackupPolicy {
  readonly limits:AssetLibraryBackupLimits;
  readonly buildLibrary:(db:Database)=>FullLibraryBackup;
  readonly buildSaveRecords?:(db:Database)=>SaveLibraryRecords|undefined;
}

export const LIBRARY_IDB_NAME = 'studyverse_offline_sqlite';
export const LIBRARY_IDB_VERSION = 3;
const IDB_STORE = 'database';
const IDB_KEY = 'primary_db';
export const SQLITE_VERIFICATION_DB_PREFIX = 'studyverse_p05_sqlite_verification_';

export interface PersistenceBackend {
  readonly workspaceId?: string;
  loadBytes(): Promise<Uint8Array | null>;
  saveBytes(bytes: Uint8Array): Promise<void>;
  compareAndSwapBytes(expected: Uint8Array | null, bytes: Uint8Array): Promise<boolean>;
  readProjectAssetRevision?(expected: Uint8Array, moduleId: string): Promise<AssetRevision | null>;
  compareAndSwapProjectAssets?(expected: Uint8Array, bytes: Uint8Array, change: ProjectAssetMutation): Promise<boolean>;
  compareAndSwapLibraryAssets?(expected: Uint8Array, bytes: Uint8Array, changes: readonly ProjectAssetMutation[]): Promise<boolean>;
}

function copyBytes(bytes: Uint8Array | null): Uint8Array | null {
  return bytes === null ? null : Uint8Array.from(bytes);
}

function readStoredBytes(value: unknown): Uint8Array | null {
  if (value === undefined) return null;
  if (value instanceof Uint8Array) return Uint8Array.from(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value.slice(0));
  throw new Error('Local library storage is unreadable. Existing data was not replaced.');
}

function sameBytes(a: Uint8Array | null, b: Uint8Array | null): boolean {
  if (a === null || b === null) return a === b;
  return a.length === b.length && a.every((byte, index) => byte === b[index]);
}

export class MemoryPersistenceBackend implements PersistenceBackend {
  readonly workspaceId = `memory:${crypto.randomUUID()}`;
  private data: Uint8Array | null = null;
  private readonly assetRevisions = new Map<string, AssetRevision>();
  async loadBytes(): Promise<Uint8Array | null> { return copyBytes(this.data); }
  async saveBytes(bytes: Uint8Array): Promise<void> { this.data = Uint8Array.from(bytes); }
  async compareAndSwapBytes(expected: Uint8Array | null, bytes: Uint8Array): Promise<boolean> {
    if (!sameBytes(this.data, expected)) return false;
    this.data = Uint8Array.from(bytes);
    return true;
  }
  async readProjectAssetRevision(expected: Uint8Array, moduleId: string): Promise<AssetRevision | null> {
    if (!sameBytes(this.data,expected)) throw new LocalLibraryConflictError();
    return copyAssetRevision(this.assetRevisions.get(moduleId) ?? null);
  }
  async compareAndSwapProjectAssets(expected: Uint8Array, bytes: Uint8Array, change: ProjectAssetMutation): Promise<boolean> {
    return this.compareAndSwapLibraryAssets(expected,bytes,[change]);
  }
  async compareAndSwapLibraryAssets(expected:Uint8Array,bytes:Uint8Array,changes:readonly ProjectAssetMutation[]):Promise<boolean> {
    if (!sameBytes(this.data,expected)) return false;
    const seen=new Set<string>();
    const staged=changes.map(change=>{
      if(seen.has(change.moduleId)) throw new Error('Duplicate asset mutation.');
      seen.add(change.moduleId);
      if((this.assetRevisions.get(change.moduleId)?.revision??null)!==change.expectedRevision) throw new Error('Saved asset reference mismatch.');
      return {moduleId:change.moduleId,next:copyAssetRevision(change.next)};
    });
    const snapshot=Uint8Array.from(bytes);
    for(const change of staged) {
      if(change.next) this.assetRevisions.set(change.moduleId,change.next);
      else this.assetRevisions.delete(change.moduleId);
    }
    this.data=snapshot;
    return true;
  }
}

export class IndexedDbPersistenceBackend implements PersistenceBackend {
  private readonly databaseName: string;
  readonly workspaceId: string;

  constructor(private readonly storageKey = IDB_KEY, verificationDatabaseName?: string) {
    if (verificationDatabaseName !== undefined &&
        (!verificationDatabaseName.startsWith(SQLITE_VERIFICATION_DB_PREFIX) ||
         verificationDatabaseName.length === SQLITE_VERIFICATION_DB_PREFIX.length)) {
      throw new Error('A dedicated SQLite verification database is required.');
    }
    this.databaseName = verificationDatabaseName ?? LIBRARY_IDB_NAME;
    this.workspaceId = `${this.databaseName}:${this.storageKey}`;
  }

  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      // Additive version barrier: older clients explicitly requesting v1/v2
      // cannot reopen libraries with installed asset projects. Preserve the same store,
      // keys and exact existing bytes; never delete/recreate the database.
      const req = indexedDB.open(this.databaseName, LIBRARY_IDB_VERSION);
      let blocked = false;
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE);
      };
      req.onblocked = () => {
        blocked = true;
        reject(new Error('Local library storage is blocked. Close other StudyVerse tabs and reopen.'));
      };
      req.onsuccess = () => {
        const db = req.result;
        if (blocked) { db.close(); return; }
        db.onversionchange = () => db.close();
        resolve(db);
      };
      req.onerror = () => reject(req.error?.name==='VersionError'
        ? new Error('This library requires a newer StudyVerse version. Reopen the updated application without clearing local data.')
        : req.error ?? new Error('Failed to open IndexedDB'));
    });
  }

  async loadBytes(): Promise<Uint8Array | null> {
    const db = await this.openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(this.storageKey);
        tx.oncomplete = () => {
          try { resolve(readStoredBytes(req.result)); }
          catch (error) { reject(error); }
        };
        tx.onabort = () => reject(tx.error ?? new Error('Local library read aborted.'));
      });
    } finally { db.close(); }
  }

  // Retained for explicit legacy/fixture snapshot copying. Live transactions
  // below always use compareAndSwapBytes, including initial migrations.
  async saveBytes(bytes: Uint8Array): Promise<void> {
    const snapshot = Uint8Array.from(bytes);
    const db = await this.openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error('Local library save aborted.'));
        tx.objectStore(IDB_STORE).put(snapshot, this.storageKey);
      });
    } finally { db.close(); }
  }

  async readProjectAssetRevision(expected: Uint8Array, moduleId: string): Promise<AssetRevision | null> {
    const key=projectAssetKey(this.storageKey,moduleId);
    const baseline=Uint8Array.from(expected);
    const db=await this.openDb();
    try {
      return await new Promise<AssetRevision|null>((resolve,reject)=>{
        const tx=db.transaction(IDB_STORE,'readonly');
        const store=tx.objectStore(IDB_STORE);
        const meta=store.get(this.storageKey), assets=store.get(key);
        tx.oncomplete=()=>{
          try {
            if(!sameBytes(readStoredBytes(meta.result),baseline)) throw new LocalLibraryConflictError();
            resolve(readAssetRevision(assets.result));
          } catch(error) {reject(error);}
        };
        tx.onabort=()=>reject(tx.error ?? new Error('Binary asset read aborted.'));
      });
    } finally {db.close();}
  }

  async compareAndSwapProjectAssets(expected: Uint8Array, bytes: Uint8Array, change: ProjectAssetMutation): Promise<boolean> {
    return this.compareAndSwapLibraryAssets(expected,bytes,[change]);
  }

  async compareAndSwapLibraryAssets(expected:Uint8Array,bytes:Uint8Array,changes:readonly ProjectAssetMutation[]):Promise<boolean> {
    const seen=new Set<string>();
    const records=changes.map(change=>{
      if(seen.has(change.moduleId)) throw new Error('Duplicate asset mutation.');
      seen.add(change.moduleId);
      return {key:projectAssetKey(this.storageKey,change.moduleId),expectedRevision:change.expectedRevision,next:copyAssetRevision(change.next)};
    });
    return this.commitSnapshot(expected,bytes,records);
  }

  async compareAndSwapBytes(expected: Uint8Array | null, bytes: Uint8Array): Promise<boolean> {
    return this.commitSnapshot(expected,bytes);
  }

  private async commitSnapshot(expected: Uint8Array | null, bytes: Uint8Array, assetChanges: readonly {
    key:[string,string,string];expectedRevision:string|null;next:AssetRevision|null;
  }[] = []): Promise<boolean> {
    const baseline = copyBytes(expected);
    const snapshot = Uint8Array.from(bytes);
    const db = await this.openDb();
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        const req = store.get(this.storageKey);
        let changed = false;
        let failure: unknown;
        tx.oncomplete = () => resolve(changed);
        tx.onabort = () => reject(failure ?? tx.error ?? new Error('Local library save aborted.'));
        req.onsuccess = () => {
          try {
            if (!sameBytes(readStoredBytes(req.result), baseline)) return;
            // Verify every previous asset revision before scheduling writes.
            // Request callbacks keep the same IndexedDB transaction active.
            const verifyNext=(index:number):void=>{
              try {
                if(index===assetChanges.length) {
                  store.put(snapshot,this.storageKey);
                  for(const change of assetChanges) {
                    if(change.next) store.put(change.next,change.key);
                    else store.delete(change.key);
                  }
                  changed=true;
                  return;
                }
                const change=assetChanges[index];
                const assets=store.get(change.key);
                assets.onsuccess=()=>{
                  try {
                    if((readAssetRevision(assets.result)?.revision??null)!==change.expectedRevision) throw new Error('Saved asset reference mismatch.');
                    verifyNext(index+1);
                  } catch(error) {failure=error;tx.abort();}
                };
              } catch(error) {failure=error;tx.abort();}
            };
            verifyNext(0);
          } catch (error) {
            failure = error;
            tx.abort();
          }
        };
      });
    } finally { db.close(); }
  }
}

let cachedSqlJs: SqlJsStatic | null = null;
async function getSqlJs(wasmPath?: string): Promise<SqlJsStatic> {
  if (cachedSqlJs) return cachedSqlJs;
  const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
  cachedSqlJs = await initSqlJs({
    useOldExtensionFunctions: false,
    locateFile: (file: string) => {
      if (wasmPath) return wasmPath;
      return isBrowser ? `/${file}` : `node_modules/sql.js/dist/${file}`;
    },
  });
  return cachedSqlJs;
}

function exportWithForeignKeys(db: Database): Uint8Array {
  // SQL.js export closes/reopens its internal database connection and resets
  // connection PRAGMAs. Restore foreign-key enforcement immediately.
  const bytes = db.export();
  db.exec('PRAGMA foreign_keys = ON;');
  return bytes;
}

export class LocalLibraryConflictError extends Error {
  constructor() {
    super('The local library changed in another tab. Save a copy of any unsaved work, close other StudyVerse tabs, and reopen before retrying.');
    this.name = 'LocalLibraryConflictError';
  }
}

export class OfflineSqliteDatabase {
  private tail: Promise<void> = Promise.resolve();
  private closed = false;
  private baseline: Uint8Array | null;

  private constructor(
    private db: Database, private readonly backend: PersistenceBackend,
    private readonly sql: SqlJsStatic, initialBytes: Uint8Array | null
  ) { this.baseline = copyBytes(initialBytes); }

  static async open(options?: {
    backend?: PersistenceBackend;
    wasmPath?: string;
  }): Promise<OfflineSqliteDatabase> {
    const SQL = await getSqlJs(options?.wasmPath);
    const backend = options?.backend ??
      (typeof indexedDB !== 'undefined' ? new IndexedDbPersistenceBackend() : new MemoryPersistenceBackend());

    // A simultaneous first open or upgrade can win while we migrate. Retry
    // from the winner's durable snapshot, never overwrite it with an older one.
    for (let attempt = 0; attempt < 3; attempt++) {
      const existing = await backend.loadBytes();
      const db = existing ? new SQL.Database(existing) : new SQL.Database();
      let retained = false;
      try {
        db.exec('PRAGMA foreign_keys = ON;');
        const newlyApplied = runMigrations(db);
        let baseline = existing;
        if (!existing || newlyApplied.length > 0) {
          const next = exportWithForeignKeys(db);
          if (!await backend.compareAndSwapBytes(existing, next)) continue;
          baseline = next;
        }
        const instance = new OfflineSqliteDatabase(db, backend, SQL, baseline);
        retained = true;
        return instance;
      } finally {
        if (!retained) db.close();
      }
    }
    throw new LocalLibraryConflictError();
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('Local library is closed.');
  }

  get workspaceId(): string {
    return this.backend.workspaceId ?? `${LIBRARY_IDB_NAME}:${IDB_KEY}`;
  }

  get raw(): Database {
    this.assertOpen();
    return this.db;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(() => {
      this.assertOpen();
      return task();
    });
    this.tail = result.then(() => undefined, () => undefined);
    return result;
  }

  /** A read-only freshness check for operations whose durable writes live
   * outside SQLite. A stale tab may not recreate retired game checkpoints.
   * No polling or render-loop work is performed. */
  async assertDurableSnapshotCurrent():Promise<void>{
    await this.enqueue(async()=>{
      if(!sameBytes(await this.backend.loadBytes(),this.baseline))throw new LocalLibraryConflictError();
      this.assertOpen();
    });
  }

  async persist(): Promise<void> {
    // Explicit raw snapshot persistence (no live callers); regular mutations
    // must use runInTransaction for in-memory rollback on storage failure.
    return this.enqueue(async () => {
      const next = exportWithForeignKeys(this.db);
      if (!await this.backend.compareAndSwapBytes(this.baseline, next)) throw new LocalLibraryConflictError();
      this.baseline = copyBytes(next);
    });
  }

  async runInTransaction<T>(fn: (db: Database) => T): Promise<T> {
    return this.stageTransaction(fn);
  }

  private async stageTransaction<T>(fn: (db: Database) => T, assetChange?: ProjectAssetMutation, replacement?: readonly RestoredAssetProject[], backupPolicy?:StagedAssetBackupPolicy): Promise<T> {
    return this.enqueue(async () => {
      // Readers see only the current durable snapshot while storage is pending.
      // Stage against a private database, never COMMIT into the live connection
      // and then attempt to roll it back after IndexedDB failure.
      const staged = new this.sql.Database(exportWithForeignKeys(this.db));
      let published = false;
      try {
        staged.exec('PRAGMA foreign_keys = ON; BEGIN TRANSACTION;');
        if(assetChange)assertOrdinaryBackupAssetIdentity(staged,assetChange.moduleId);
        const refsBefore=assetReferenceSignature(staged);
        let libraryChanges:ProjectAssetMutation[]|undefined;
        if(replacement!==undefined) {
          // Check before staged removal hides any protected legacy reference.
          assertOrdinaryBackupStorage(staged);
          for(const project of replacement)assertOrdinaryBackupAssetIdentity(staged,project.moduleId);
          const old=new Map<string,string>((staged.exec('SELECT module_id, revision FROM game_asset_refs')[0]?.values??[]).map(row=>[String(row[0]),String(row[1])]));
          const incoming=new Map<string,AssetRevision>();
          for(const project of replacement) {
            if(incoming.has(project.moduleId)) throw new Error('Duplicate restored asset project.');
            incoming.set(project.moduleId,{revision:crypto.randomUUID(),assets:project.assets});
          }
          libraryChanges=[...new Set([...old.keys(),...incoming.keys()])].map(moduleId=>({moduleId,expectedRevision:old.get(moduleId)??null,next:incoming.get(moduleId)??null}));
          staged.run('DELETE FROM game_asset_refs');
        }
        const result = fn(staged);
        if(assetChange)assertOrdinaryBackupAssetIdentity(staged,assetChange.moduleId);
        if(replacement!==undefined) {
          if(assetReferenceSignature(staged)!=='[]') throw new Error('Unexpected asset references during restore.');
          for(const change of libraryChanges!) {
            assertOrdinaryBackupAssetIdentity(staged,change.moduleId);
            if(!change.next) continue;
            const paths=new Set(this.projectTextPaths(staged,change.moduleId).map(path=>validateAssetPath(path).toLowerCase()));
            if(staged.exec('SELECT installed FROM game_modules WHERE id=?',[change.moduleId])[0]?.values[0]?.[0]) throw new Error('Asset-bearing games cannot be installed until the compatible runtime is ready.');
            for(const asset of change.next.assets) {
              if(paths.has(asset.descriptor.path.toLowerCase())) throw new Error('Restored asset conflicts with normalized source path.');
            }
            staged.run('INSERT INTO game_asset_refs VALUES (?,?)',[change.moduleId,change.next.revision]);
          }
        } else if (!assetChange && assetReferenceSignature(staged)!==refsBefore) throw new Error('Asset references require a coordinated binary transaction.');
        if (result && typeof (result as {then?: unknown}).then === 'function') {
          throw new Error('SQLite transaction callbacks must be synchronous.');
        }
        // Legacy attachment revisions are authoritative until the universal editor cutover.
        // Invalidate only migration mirrors when their corresponding legacy revision changes.
        // The content objects are retained; a later migration can safely rebuild the mirror.
        for (const change of libraryChanges ?? (assetChange ? [assetChange] : [])) {
          if (change.expectedRevision === (change.next?.revision ?? null)) continue;
          staged.run(`DELETE FROM project_asset_manifests WHERE module_id = ? AND revision = ?`, [change.moduleId, change.expectedRevision]);
        }
        if(backupPolicy&&assetChange) await this.validateStagedAssetBackup(staged,assetChange,backupPolicy);
        staged.exec('COMMIT;');
        const next = exportWithForeignKeys(staged);
        const saved = libraryChanges!==undefined
          ? await this.backend.compareAndSwapLibraryAssets!(this.baseline!,next,libraryChanges)
          : assetChange
            ? await this.backend.compareAndSwapProjectAssets!(this.baseline!,next,assetChange)
            : await this.backend.compareAndSwapBytes(this.baseline,next);
        if (!saved) throw new LocalLibraryConflictError();
        this.baseline = copyBytes(next);
        // An already-started save may finish in its original account after
        // sign-out; never publish its connection into a departing workspace.
        if (!this.closed) {
          const previous = this.db;
          this.db = staged;
          published = true;
          previous.close();
        }
        return result;
      } finally {
        if (!published) staged.close();
      }
    });
  }

  // Validate the complete staged library against the same backup limits
  // before its durable commit. A competing tab invalidates the baseline CAS.
  private async validateStagedAssetBackup(staged:Database,change:ProjectAssetMutation,policy:StagedAssetBackupPolicy):Promise<void> {
    const {limits}=policy;
    assertOrdinaryBackupStorage(staged);
    assertAssetLibraryLimits(limits);
    const refs=staged.exec('SELECT module_id,revision FROM game_asset_refs ORDER BY module_id')[0]?.values??[];
    if(!refs.length)return; // removing the last asset remains a recovery path
    if(refs.length>limits.maxProjects)throw Error('Library asset project limit exceeded. Remove an asset project before saving.');
    if(!this.baseline||!this.backend.readProjectAssetRevision)throw Error('Binary backup storage unavailable.');
    const projects:AssetBackupProject[]=[];
    const budgetsByModule=new Map<string,AssetBudget>();
    for(const row of refs) {
      const moduleId=String(row[0]),revision=String(row[1]);
      const saved=moduleId===change.moduleId?change.next:await this.backend.readProjectAssetRevision(this.baseline,moduleId);
      if(!saved||saved.revision!==revision)throw Error('Saved asset reference mismatch.');
      const paths=this.projectTextPaths(staged,moduleId);
      const budget=this.projectAssetBudget(staged,moduleId,limits);
      budgetsByModule.set(moduleId,budget);
      const entries=await encodeAssetBackupEntries(saved.assets,paths,budget);
      projects.push({moduleId,entries});
      assertLibraryAssetTotals(projects,limits,budgetsByModule);
    }
    const library=policy.buildLibrary(staged),saveRecords=policy.buildSaveRecords?.(staged);
    if(saveRecords){await serializeSaveLibraryBackup({backup_version:3,app:'StudyVerse Offline',library,game_assets:projects,...saveRecords},limits);return;}
    const raw=serializeAssetLibraryBackup({backup_version:2,app:'StudyVerse Offline',library,game_assets:projects},limits);
    await decodeAssetLibraryBackup(raw,limits);
  }

  /** Consistent library snapshot, including all referenced binary revisions. */
  async readAssetLibrarySnapshot<T>(readLibrary:()=>T,limits:AssetLibraryBackupLimits):Promise<{library:T;projects:AssetBackupProject[]}> {
    assertAssetLibraryLimits(limits);
    return this.enqueue(async()=>{
      if(!this.backend.readProjectAssetRevision||!this.baseline) throw new Error('Binary backup storage unavailable.');
      assertOrdinaryBackupStorage(this.db);
      const library=readLibrary();
      const refs=this.db.exec('SELECT module_id,revision FROM game_asset_refs ORDER BY module_id')[0]?.values??[];
      if(refs.length>limits.maxProjects) throw new Error('Library asset project limit exceeded.');
      const projects:AssetBackupProject[]=[];
      const budgetsByModule=new Map<string,AssetBudget>();
      for(const row of refs) {
        this.assertOpen();
        const moduleId=String(row[0]),revision=String(row[1]);
        const paths=this.projectTextPaths(this.db,moduleId);
        const budget=this.projectAssetBudget(this.db,moduleId,limits);
        budgetsByModule.set(moduleId,budget);
        const saved=await this.backend.readProjectAssetRevision(this.baseline,moduleId);
        if(!saved||saved.revision!==revision) throw new Error('Saved asset reference mismatch.');
        const entries=await encodeAssetBackupEntries(saved.assets,paths,budget);
        projects.push({moduleId,entries});
        assertLibraryAssetTotals(projects,limits,budgetsByModule);
      }
      this.assertOpen();
      return {library,projects};
    });
  }

  /** Used only after the complete v2 envelope and bytes have been validated. */
  async restoreAssetLibrary<T>(fn:(db:Database)=>T,projects:readonly RestoredAssetProject[]):Promise<T> {
    if(!this.backend.compareAndSwapLibraryAssets||!this.baseline) throw new Error('Binary backup storage unavailable.');
    const snapshot=projects.map(project=>({moduleId:project.moduleId,assets:project.assets.map(asset=>({descriptor:{...asset.descriptor},bytes:Uint8Array.from(asset.bytes)}))}));
    return this.stageTransaction(fn,undefined,snapshot);
  }

  /** Internal P05 path, not called by the IDE or a public import workflow. */
  async readProjectAssets(moduleId: string, budget: AssetBudget): Promise<AssetRevision | null> {
    return this.enqueue(async()=>{
      if (!this.backend.readProjectAssetRevision || !this.baseline) throw new Error('Binary asset storage unavailable.');
      assertOrdinaryBackupAssetIdentity(this.db,moduleId);
      const ref=getAssetReference(this.db,moduleId);
      const paths=this.projectTextPaths(this.db,moduleId);
      const revision=await this.backend.readProjectAssetRevision(this.baseline,moduleId);
      if ((revision?.revision ?? null)!==ref) throw new Error('Saved asset reference mismatch.');
      if (revision) await encodeAssetBackupEntries(revision.assets,paths,budget);
      return revision;
    });
  }

  private projectAssetBudget(db: Database, moduleId: string, limits: AssetLibraryBackupLimits): AssetBudget {
    const row=db.exec('SELECT game_type FROM game_modules WHERE id = ?', [moduleId])[0]?.values[0];
    return row && String(row[0] ?? '') === 'study_session' && limits.sessionProject
      ? limits.sessionProject
      : limits.project;
  }

  private projectTextPaths(db: Database,moduleId: string): string[] {
    assertOrdinaryBackupAssetIdentity(db,moduleId);
    const row=db.exec('SELECT is_builtin, is_compiled_app, game_type, files_json, entry_file, framework, portable_package FROM game_modules WHERE id = ?', [moduleId])[0]?.values[0];
    const gameType=row?String(row[2]??''):'';
    const framework=row?String(row[5]??''):'';
    const standardAllowed=gameType==='standard_study';
    const sessionAllowed=gameType==='study_session'&&framework==='vanilla';
    if (!row || row[0] || row[1] || row[6]!=null || (!standardAllowed && !sessionAllowed)) {
      throw new Error('Assets require an editable Standard or Vanilla Session project.');
    }
    const files:unknown=row[3] ? JSON.parse(String(row[3])) : [];
    if (!Array.isArray(files) || files.some(file=>!file || typeof file.path!=='string')) throw new Error('Invalid project source paths.');
    return [...files.map(file=>String(file.path)),...(typeof row[4]==='string'?[row[4]]:[])];
  }

  /** Stage source metadata and its exact binary revision in one durable save. */
  async saveProjectWithAssets<T>(
    moduleId:string,expectedRevision:string|null,inputs:readonly CandidateAssetInput[],
    textPaths:readonly string[],budget:AssetBudget,saveSource:(db:Database)=>T,backupPolicy?:StagedAssetBackupPolicy
  ):Promise<{value:T;revision:AssetRevision|null}> {
    this.assertOpen();
    if(!this.backend.compareAndSwapProjectAssets) throw new Error('Binary asset storage unavailable.');
    assertOrdinaryBackupAssetIdentity(this.db,moduleId);
    const assets=await prepareCandidateAssetBytes(inputs,textPaths,budget);
    const next:AssetRevision|null=assets.length?{revision:crypto.randomUUID(),assets}:null;
    const value=await this.stageTransaction(staged=>{
      if(getAssetReference(staged,moduleId)!==expectedRevision) throw new LocalLibraryConflictError();
      const refsBefore=assetReferenceSignature(staged);
      const result=saveSource(staged);
      if(assetReferenceSignature(staged)!==refsBefore) throw new Error('Unexpected asset references during project save.');
      const paths=new Set(this.projectTextPaths(staged,moduleId).map(path=>validateAssetPath(path).toLowerCase()));
      if(next) {
        const installed=staged.exec('SELECT installed FROM game_modules WHERE id=?',[moduleId])[0]?.values[0]?.[0];
        if(installed) throw new Error('Asset-bearing games cannot be installed until the compatible runtime is ready.');
        for(const asset of next.assets) if(paths.has(asset.descriptor.path.toLowerCase())) throw new Error('Asset conflicts with saved source path.');
        staged.run('INSERT OR REPLACE INTO game_asset_refs VALUES (?,?)',[moduleId,next.revision]);
      } else staged.run('DELETE FROM game_asset_refs WHERE module_id=?',[moduleId]);
      return result;
    },{moduleId,expectedRevision,next},undefined,backupPolicy);
    return {value,revision:copyAssetRevision(next)};
  }

  async deleteProjectWithAssets(moduleId:string,expectedRevision:string,deleteSource:(db:Database)=>void):Promise<void> {
    this.assertOpen();
    assertOrdinaryBackupAssetIdentity(this.db,moduleId);
    if(!this.backend.compareAndSwapProjectAssets)throw Error('Binary asset storage unavailable.');
    await this.stageTransaction(staged=>{
      if(getAssetReference(staged,moduleId)!==expectedRevision)throw new LocalLibraryConflictError();
      staged.run('DELETE FROM game_asset_refs WHERE module_id=?',[moduleId]);
      deleteSource(staged);
    },{moduleId,expectedRevision,next:null});
  }

  async replaceProjectAssets(moduleId: string, expectedRevision: string|null, inputs: readonly CandidateAssetInput[], budget: AssetBudget): Promise<AssetRevision|null> {
    this.assertOpen();
    const textPaths=this.projectTextPaths(this.db,moduleId);
    const saved=await this.saveProjectWithAssets(moduleId,expectedRevision,inputs,textPaths,budget,staged=>{
      if(JSON.stringify(this.projectTextPaths(staged,moduleId))!==JSON.stringify(textPaths)) throw new LocalLibraryConflictError();
    });
    return saved.revision;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.db.close();
  }
}
