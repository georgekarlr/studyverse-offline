import {digestSessionQueues,restoreSessionQueues,sessionQueueKey,splitSessionQueues} from './sessionRecoveryQueues';
import {writeOwnedSessionRecovery} from './sessionRecoveryWorkerClient';
import {SessionWriteError,SESSION_RECOVERY_DB,SESSION_RECOVERY_STORE} from './sessionRecoveryCommit';
import {
  recordWorkspaceAssetDigests,
  removeWorkspaceAssetRecord,
} from './projectContent/casLeaseRegistry';
import { isQuotaExceededError, normalizeStorageError } from './projectContent/quotaManager';
import { getAppLifecycleCoordinator } from '../runtime/lifecycleCoordinator';

export type RecoveryActivityType =
  | 'standard_study'
  | 'session_study'
  | 'adventure_run'
  | 'independent_run'
  | 'study_set_draft'
  | 'game_ide_draft';

export interface RecoveryCheckpoint<T = unknown> {
  schemaVersion: number;
  checkpointId: string;
  ownerId: string;
  activityId: string;
  activityType: RecoveryActivityType;
  revision: number;
  updatedAt: number;
  state: T;
}

export interface StagedDraftAssetRef {
  path: string;
  mimeType: string;
  category: 'texture' | 'universal';
  byteLength: number;
  digest: string;
  storageBackend?: 'opfs' | 'indexeddb' | 'memory';
  width?: number;
  height?: number;
}

export class RecoveryConflictError extends Error {
  readonly checkpointId: string;
  readonly expectedRevision: number;
  readonly actualRevision: number;

  constructor(checkpointId: string, expectedRevision: number, actualRevision: number) {
    super(
      'This draft or session was updated in another view or tab. Choose whether to recover or discard.'
    );
    this.name = 'RecoveryConflictError';
    this.checkpointId = checkpointId;
    this.expectedRevision = expectedRevision;
    this.actualRevision = actualRevision;
  }
}

export class RecoveryValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecoveryValidationError';
  }
}

const RECOVERY_DB_NAME = SESSION_RECOVERY_DB;
const RECOVERY_STORE_NAME = SESSION_RECOVERY_STORE;
const MAX_ID_LENGTH = 160;
const MAX_CHECKPOINT_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES: ReadonlySet<RecoveryActivityType> = new Set([
  'standard_study',
  'session_study',
  'adventure_run',
  'independent_run',
  'study_set_draft',
  'game_ide_draft',
]);

interface StoredCheckpointRow<T = unknown> extends RecoveryCheckpoint<T> {
  key: string;
  /** Present only on compact Session Study rows. The public record is hydrated. */
  sessionQueueRef?:string;
  sessionQueueOverhead?:number;
  sessionWriteId?:string;
}

const memoryCheckpoints = new Map<string, StoredCheckpointRow>();
// Deleting an activity must not reuse a revision when it is recreated. Keep
// only a high-water mark, not discarded work. This reserved key cannot be a
// valid activity key, and the metadata has no ownerId index entry.
const revisionFloorKey = (key:string) => '::revision-floor::'+key;
const memoryRevisionFloors = new Map<string,number>();

// Retire only a generation that an atomic checkpoint transaction actually
// replaced/deleted. Never infer that an unreferenced staging lease is orphaned.
const retiredLeasePrefix=(owner:string)=>'::retired-draft-lease::'+owner+'::';
const retiredLeaseKey=(owner:string,lease:string)=>retiredLeasePrefix(owner)+lease;
function generationLease(state:unknown):string|null {
  if(!state||typeof state!=='object')return null;
  const lease=(state as {assetLeaseKey?:unknown}).assetLeaseKey;
  return typeof lease==='string'&&/^draft-gen-[a-f0-9-]{36}$/.test(lease)?lease:null;
}
interface RetiredDraftLease {
  key:string;
  lease:string;
  released:boolean;
}
function retireDraftLease(store:IDBObjectStore,owner:string,previous:StoredCheckpointRow|undefined,nextLease:string|null):void {
  if(previous?.activityType!=='game_ide_draft')return;
  const lease=generationLease(previous.state);
  if(lease&&lease!==nextLease){
    const marker:RetiredDraftLease={key:retiredLeaseKey(owner,lease),lease,released:false};
    store.put(marker);
  }
}
function readRevisionFloor(raw:unknown,key:string):number {
  if(raw===undefined)return 0;
  if(!raw||typeof raw!=='object')throw new RecoveryValidationError('Recovery revision metadata is invalid.');
  const row=raw as {key?:unknown;floor?:unknown};
  if(row.key!==revisionFloorKey(key)||typeof row.floor!=='number'||
      !Number.isSafeInteger(row.floor)||row.floor<1)
    throw new RecoveryValidationError('Recovery revision metadata is invalid.');
  return row.floor;
}
function nextRecoveryRevision(current:number,floor:number):number {
  const next=Math.max(current,floor)+1;
  if(!Number.isSafeInteger(next))throw new RecoveryValidationError('Recovery revision limit reached.');
  return next;
}
function assertRevisionAboveFloor(revision:number,floor:number):void {
  if(revision<=floor)throw new RecoveryValidationError('A previous application version reused a discarded recovery revision. The saved data has been retained.');
}
const writeQueues = new Map<string, Promise<unknown>>();
const flushHandlers = new Map<string, (strict: boolean) => void | Promise<void>>();
let lifecycleFlushBound = false;

function ensureLifecycleFlushBinding(): void {
  if (lifecycleFlushBound) return;
  lifecycleFlushBound = true;
  getAppLifecycleCoordinator().onCheckpointFlush(async (reason) => {
    await flushAllRecoveryWrites(reason === 'explicit');
  });
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function assertBoundedId(value: string, label: string): string {
  if (typeof value !== 'string') {
    throw new RecoveryValidationError(`${label} must be a string.`);
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_ID_LENGTH || trimmed.includes('::')) {
    throw new RecoveryValidationError(`${label} is invalid.`);
  }
  return trimmed;
}

function assertValidType(activityType: RecoveryActivityType): void {
  if (!ALLOWED_TYPES.has(activityType)) {
    throw new RecoveryValidationError(`Unsupported recovery activity type "${String(activityType)}".`);
  }
}

export function buildCheckpointId(
  ownerId: string,
  activityType: RecoveryActivityType,
  activityId: string
): string {
  const o = assertBoundedId(ownerId, 'ownerId');
  assertValidType(activityType);
  const a = assertBoundedId(activityId, 'activityId');
  return `${o}::${activityType}::${a}`;
}

function assertCheckpointBounds<T>(checkpoint: RecoveryCheckpoint<T>): void {
  if (
    !checkpoint ||
    typeof checkpoint !== 'object' ||
    !Number.isSafeInteger(checkpoint.schemaVersion) ||
    checkpoint.schemaVersion < 1 ||
    !Number.isSafeInteger(checkpoint.revision) ||
    checkpoint.revision < 1 ||
    !Number.isFinite(checkpoint.updatedAt)
  ) {
    throw new RecoveryValidationError('Recovery checkpoint header is invalid.');
  }
  const bytes = new TextEncoder().encode(JSON.stringify(checkpoint)).byteLength;
  if (bytes > MAX_CHECKPOINT_BYTES) {
    throw new RecoveryValidationError(
      'Draft checkpoint exceeds the 10 MiB metadata limit. Large binary files are stored separately.'
    );
  }
}

function isValidStoredRow(raw: unknown, expectedOwnerId: string): raw is StoredCheckpointRow {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Partial<StoredCheckpointRow>;
  return (
    typeof r.key === 'string' &&
    typeof r.checkpointId === 'string' &&
    typeof r.ownerId === 'string' &&
    r.ownerId === expectedOwnerId &&
    typeof r.activityId === 'string' &&
    typeof r.activityType === 'string' &&
    ALLOWED_TYPES.has(r.activityType as RecoveryActivityType) &&
    r.key === r.checkpointId &&
    r.key === `${r.ownerId}::${r.activityType}::${r.activityId}` &&
    Number.isSafeInteger(r.schemaVersion) && Number(r.schemaVersion) > 0 &&
    Number.isSafeInteger(r.revision) && Number(r.revision) > 0 &&
    Number.isFinite(r.updatedAt) &&
    'state' in r
  );
}

function openRecoveryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!hasIndexedDb()) {
      reject(new Error('IndexedDB is unavailable.'));
      return;
    }
    const req = indexedDB.open(RECOVERY_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(RECOVERY_STORE_NAME)) {
        const store = db.createObjectStore(RECOVERY_STORE_NAME, { keyPath: 'key' });
        store.createIndex('ownerId', 'ownerId', { unique: false });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    req.onerror = () => reject(req.error ?? new Error('Unable to open recovery database.'));
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

function enqueueKeyWrite<R>(key: string, fn: () => Promise<R>): Promise<R> {
  const prev = writeQueues.get(key) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  const tracked = next.finally(() => {
    if (writeQueues.get(key) === tracked) {
      writeQueues.delete(key);
    }
  });
  writeQueues.set(key, tracked);
  return tracked;
}

export async function getRecoveryCheckpoint<T>(
  ownerId: string,
  activityType: RecoveryActivityType,
  activityId: string
): Promise<RecoveryCheckpoint<T> | null> {
  ensureLifecycleFlushBinding();
  const owner = assertBoundedId(ownerId, 'ownerId');
  const id = assertBoundedId(activityId, 'activityId');
  const key = buildCheckpointId(owner, activityType, id);

  const pending = writeQueues.get(key);
  if (pending) await pending.catch(() => undefined);

  if (!hasIndexedDb()) {
    const row = memoryCheckpoints.get(key);
    if (!row) return null;
    if (!isValidStoredRow(row, owner) || row.key !== key) throw new RecoveryValidationError('Saved recovery checkpoint is invalid.');
    assertRevisionAboveFloor(row.revision,memoryRevisionFloors.get(key)??0);
    assertCheckpointBounds(row);
    return structuredClone(stripKey(row)) as RecoveryCheckpoint<T>;
  }

  const db = await openRecoveryDb();
  try {
    const {raw,floor,queues}=await new Promise<{raw:unknown;floor:number;queues:unknown}>((resolve,reject)=>{
      const tx=db.transaction(RECOVERY_STORE_NAME,'readonly');
      const store=tx.objectStore(RECOVERY_STORE_NAME);
      const req=store.get(key), floorReq=store.get(revisionFloorKey(key));
      const queueReq=activityType==='session_study'?store.get(sessionQueueKey(key)):null;
      tx.oncomplete=()=>{
        try{resolve({raw:req.result??null,floor:readRevisionFloor(floorReq.result,key),queues:queueReq?.result});}
        catch(error){reject(error);}
      };
      tx.onabort=()=>reject(tx.error??new Error('Unable to read recovery checkpoint.'));
    });
    if (!raw) return null;
    if (!isValidStoredRow(raw, owner) || raw.key !== key) throw new RecoveryValidationError('Saved recovery checkpoint is invalid.');
    assertRevisionAboveFloor(raw.revision,floor);
    let hydrated=raw;
    if(raw.sessionQueueRef!==undefined){
      if(activityType!=='session_study'||typeof raw.sessionQueueRef!=='string')throw new RecoveryValidationError('Saved session queue reference is invalid.');
      try{
        const state=restoreSessionQueues(raw.state,queues,key,raw.sessionQueueRef);
        // Validate the content-addressed sidecar on recovery, not every save.
        if(/^[a-f0-9]{64}$/.test(raw.sessionQueueRef)){
          const bundle=splitSessionQueues(state);const digest=bundle?await digestSessionQueues(bundle.queues):null;
          if(digest!==null&&digest!==raw.sessionQueueRef)throw Error('Saved session queue integrity check failed.');
        }
        const {sessionQueueRef:_ref,sessionQueueOverhead:_overhead,sessionWriteId:_write,...header}=raw;hydrated={...header,state};
      }catch(error){throw new RecoveryValidationError(error instanceof Error?error.message:'Saved session queue data is invalid.');}
    }
    // Internal transaction identifiers never count toward the public metadata budget.
    const {sessionWriteId:_write,sessionQueueOverhead:_overhead,...logical}=hydrated;
    assertCheckpointBounds(logical);
    return structuredClone(stripKey(hydrated)) as RecoveryCheckpoint<T>;
  } finally {
    db.close();
  }
}

type RecoveryWriteParams<T> = {
  ownerId: string;
  activityType: RecoveryActivityType;
  activityId: string;
  schemaVersion: number;
  state: T;
  expectedRevision?: number;
};

export function putRecoveryCheckpoint<T>(params: RecoveryWriteParams<T>): Promise<RecoveryCheckpoint<T>> {
  return writeRecoveryCheckpoint(params,false);
}

/** Trusted serialized writer only: state is a detached snapshot that the
 * caller must not mutate or expose after transfer. */
export function putOwnedRecoveryCheckpoint<T>(params: RecoveryWriteParams<T>): Promise<RecoveryCheckpoint<T>> {
  return writeRecoveryCheckpoint(params,true);
}

async function writeRecoveryCheckpoint<T>(params: RecoveryWriteParams<T>,owned:boolean): Promise<RecoveryCheckpoint<T>> {
  ensureLifecycleFlushBinding();
  const owner = assertBoundedId(params.ownerId, 'ownerId');
  assertValidType(params.activityType);
  const activityId = assertBoundedId(params.activityId, 'activityId');
  const key = buildCheckpointId(owner, params.activityType, activityId);

  return enqueueKeyWrite(key, async () => {
    const cleanState = owned ? params.state : structuredClone(params.state);
    const now = Date.now();

    if (!hasIndexedDb()) {
      const existing = memoryCheckpoints.get(key);
      if(existing&&!isValidStoredRow(existing,owner))throw new RecoveryValidationError('The existing recovery checkpoint is invalid and has been retained.');
      const currentRev=existing?.revision??0;
      const floor=memoryRevisionFloors.get(key)??0;
      if(existing)assertRevisionAboveFloor(currentRev,floor);
      if (params.expectedRevision !== undefined && currentRev !== params.expectedRevision) {
        throw new RecoveryConflictError(key, params.expectedRevision, currentRev);
      }
      const next: StoredCheckpointRow<T> = {
        key,
        checkpointId: key,
        schemaVersion: params.schemaVersion,
        ownerId: owner,
        activityId,
        activityType: params.activityType,
        revision: nextRecoveryRevision(currentRev,floor),
        updatedAt: now,
        state: cleanState,
      };
      assertCheckpointBounds(next);
      memoryCheckpoints.set(key, next);
      return structuredClone(stripKey(next));
    }

    if(owned&&params.activityType==='session_study'&&params.expectedRevision!==undefined){
      try{
        const saved=await writeOwnedSessionRecovery({key,ownerId:owner,activityId,schemaVersion:params.schemaVersion,expectedRevision:params.expectedRevision,state:cleanState});
        return {checkpointId:key,ownerId:owner,activityId,activityType:params.activityType,schemaVersion:params.schemaVersion,revision:saved.revision,updatedAt:saved.updatedAt,state:cleanState};
      }catch(error){
        if(error instanceof SessionWriteError){
          if(error.code==='conflict')throw new RecoveryConflictError(key,params.expectedRevision,error.actualRevision??0);
          throw new RecoveryValidationError(error.message);
        }
        if(isQuotaExceededError(error))throw normalizeStorageError(error,'saving a recovery checkpoint');
        throw error;
      }
    }

    const db = await openRecoveryDb();
    try {
      const saved = await new Promise<RecoveryCheckpoint<T>>((resolve, reject) => {
        const tx = db.transaction(RECOVERY_STORE_NAME, 'readwrite');
        const store = tx.objectStore(RECOVERY_STORE_NAME);
        const getReq = store.get(key);
        const floorReq = store.get(revisionFloorKey(key));
        const candidateLease=params.activityType==='game_ide_draft'?generationLease(cleanState):null;
        const retirementReq=candidateLease?store.get(retiredLeaseKey(owner,candidateLease)):null;
        let resultRow: StoredCheckpointRow<T> | null = null;
        let txErr: Error | null = null;

        getReq.onerror = () => {
          txErr = getReq.error ?? new Error('Unable to read checkpoint revision.');
          tx.abort();
        };

        const onRead=()=>{
          if(getReq.readyState!=='done'||floorReq.readyState!=='done'||
             (retirementReq&&retirementReq.readyState!=='done'))return;
          try {
            if(retirementReq?.result!==undefined)throw new RecoveryValidationError('A retired draft asset generation cannot be reused.');
            const floor=readRevisionFloor(floorReq.result,key);
            const existing = getReq.result;
            if (existing && typeof existing === 'object' && (existing as { ownerId?: string }).ownerId !== owner) {
              throw new RecoveryValidationError('Account ownership mismatch on recovery checkpoint.');
            }
            if(existing && !isValidStoredRow(existing,owner)) {
              throw new RecoveryValidationError('The existing recovery checkpoint is invalid and has been retained.');
            }
            const currentRev = existing ? existing.revision : 0;
            if(existing)assertRevisionAboveFloor(currentRev,floor);
            if (
              params.expectedRevision !== undefined &&
              currentRev !== params.expectedRevision
            ) {
              throw new RecoveryConflictError(key, params.expectedRevision, currentRev);
            }
            resultRow = {
              key,
              checkpointId: key,
              schemaVersion: params.schemaVersion,
              ownerId: owner,
              activityId,
              activityType: params.activityType,
              revision: nextRecoveryRevision(currentRev,floor),
              updatedAt: now,
              state: cleanState,
            };
            assertCheckpointBounds(resultRow);
            retireDraftLease(store,owner,existing,candidateLease);
            if(params.activityType==='session_study')store.delete(sessionQueueKey(key));
            store.put(resultRow);
          } catch (err) {
            txErr = err instanceof Error ? err : new Error(String(err));
            tx.abort();
          }
        };

        getReq.onsuccess=onRead;
        floorReq.onsuccess=onRead;
        if(retirementReq)retirementReq.onsuccess=onRead;
        tx.oncomplete = () => {
          // IndexedDB already took a detached copy at store.put; no in-memory row is retained.
          if (resultRow) resolve(stripKey(resultRow));
          else reject(txErr ?? new Error('Failed to commit recovery checkpoint.'));
        };
        tx.onabort = () => {
          const reason = txErr ?? tx.error ?? new Error('Failed to save recovery checkpoint.');
          if (isQuotaExceededError(reason)) {
            reject(normalizeStorageError(reason, 'saving a recovery checkpoint'));
          } else {
            reject(reason);
          }
        };
      });
      return saved;
    } finally {
      db.close();
    }
  });
}

export async function deleteRecoveryCheckpoint(
  ownerId: string,
  activityType: RecoveryActivityType,
  activityId: string,
  expectedRevision?: number
): Promise<void> {
  ensureLifecycleFlushBinding();
  const owner = assertBoundedId(ownerId, 'ownerId');
  assertValidType(activityType);
  const id = assertBoundedId(activityId, 'activityId');
  const key = buildCheckpointId(owner, activityType, id);

  return enqueueKeyWrite(key, async () => {
    if (!hasIndexedDb()) {
      const existing = memoryCheckpoints.get(key);
      if(existing&&!isValidStoredRow(existing,owner))throw new RecoveryValidationError('The existing recovery checkpoint is invalid and has been retained.');
      const revision = existing?.revision ?? 0;
      const floor=memoryRevisionFloors.get(key)??0;
      if(existing)assertRevisionAboveFloor(revision,floor);
      if (expectedRevision !== undefined && revision !== expectedRevision) {
        throw new RecoveryConflictError(key, expectedRevision, revision);
      }
      if (existing && existing.ownerId === owner) {
        memoryRevisionFloors.set(key,Math.max(floor,revision));
        memoryCheckpoints.delete(key);
      }
      return;
    }
    const db = await openRecoveryDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(RECOVERY_STORE_NAME, 'readwrite');
        const store = tx.objectStore(RECOVERY_STORE_NAME);
        const req = store.get(key), floorReq=store.get(revisionFloorKey(key));
        let failure:unknown;
        const onRead=()=>{
          if(req.readyState!=='done'||floorReq.readyState!=='done')return;
          try{
            const existing=req.result;
            const floor=readRevisionFloor(floorReq.result,key);
            if(existing&&!isValidStoredRow(existing,owner))
              throw new RecoveryValidationError('The existing recovery checkpoint is invalid and has been retained.');
            const revision=existing?.revision??0;
            if(existing)assertRevisionAboveFloor(revision,floor);
            if(expectedRevision!==undefined&&revision!==expectedRevision)
              throw new RecoveryConflictError(key,expectedRevision,revision);
            if(existing){
              retireDraftLease(store,owner,existing,null);
              store.put({key:revisionFloorKey(key),floor:Math.max(floor,revision)});
              store.delete(key);
            }
            // Also remove an orphan left by a legacy client after a fenced delete.
            if(activityType==='session_study')store.delete(sessionQueueKey(key));
          }catch(error){failure=error;tx.abort();}
        };
        req.onsuccess=onRead;
        floorReq.onsuccess=onRead;
        tx.oncomplete=()=>resolve();
        tx.onabort=()=>reject(failure??tx.error??new Error('Unable to delete recovery checkpoint.'));
      });
    } finally {
      db.close();
    }
  });
}

export async function listRecoveryCheckpoints<T = unknown>(
  ownerId: string,
  activityType?: RecoveryActivityType
): Promise<RecoveryCheckpoint<T>[]> {
  ensureLifecycleFlushBinding();
  const owner = assertBoundedId(ownerId, 'ownerId');
  if (activityType !== undefined) assertValidType(activityType);

  await Promise.allSettled(Array.from(writeQueues.values()));

  if (!hasIndexedDb()) {
    const results: RecoveryCheckpoint<T>[] = [];
    for (const row of memoryCheckpoints.values()) {
      if (!isValidStoredRow(row, owner)) continue;
      if (activityType && row.activityType !== activityType) continue;
      assertRevisionAboveFloor(row.revision,memoryRevisionFloors.get(row.key)??0);
      results.push(structuredClone(stripKey(row)) as RecoveryCheckpoint<T>);
    }
    return results.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  const db = await openRecoveryDb();
  try {
    const rows = await new Promise<unknown[]>((resolve, reject) => {
      const tx = db.transaction(RECOVERY_STORE_NAME, 'readonly');
      const store = tx.objectStore(RECOVERY_STORE_NAME);
      const index = store.index('ownerId');
      const req = index.getAll(IDBKeyRange.only(owner));
      req.onsuccess = () => resolve((req.result as unknown[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error('Unable to list recovery checkpoints.'));
    });
    const out: RecoveryCheckpoint<T>[] = [];
    for (const row of rows) {
      if (!isValidStoredRow(row, owner)) continue;
      if (activityType && row.activityType !== activityType) continue;
      // Re-read through the checked path: legacy clients may have replaced
      // the indexed row after deletion. Do not offer stale or fenced records.
      const current=await getRecoveryCheckpoint<T>(owner,row.activityType,row.activityId);
      if(current)out.push(current);
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  } finally {
    db.close();
  }
}

export async function protectDraftAssetDigests(
  ownerId: string,
  workspaceKey: string,
  digests: Iterable<string>
): Promise<void> {
  const owner = assertBoundedId(ownerId, 'ownerId');
  const ws = assertBoundedId(workspaceKey, 'workspaceKey');
  await recordWorkspaceAssetDigests(`draft:${owner}:${ws}`, digests);
}

export async function releaseDraftAssetDigests(
  ownerId: string,
  workspaceKey: string
): Promise<void> {
  const owner = assertBoundedId(ownerId, 'ownerId');
  const ws = assertBoundedId(workspaceKey, 'workspaceKey');
  await removeWorkspaceAssetRecord(`draft:${owner}:${ws}`);
}

/**
 * Retry only transaction-proven retirements. The marker stays after release
 * to prevent a delayed writer from reattaching that generation. A failure
 * retains the pending marker. No asset bytes, source or user contents are
 * stored in retirement metadata.
 */
export async function drainRetiredDraftAssetLeases(ownerId:string):Promise<number>{
  if(!hasIndexedDb())return 0;
  const owner=assertBoundedId(ownerId,'ownerId');
  const prefix=retiredLeasePrefix(owner);
  const db=await openRecoveryDb();
  try{
    const pending=await new Promise<RetiredDraftLease[]>((resolve,reject)=>{
      const tx=db.transaction(RECOVERY_STORE_NAME,'readonly');
      const store=tx.objectStore(RECOVERY_STORE_NAME);
      const marks=store.getAll(IDBKeyRange.bound(prefix,prefix+'\uffff'));
      const checkpoints=store.index('ownerId').getAll(IDBKeyRange.only(owner));
      tx.oncomplete=()=>{
        try{
          const live=new Set<string>();
          for(const row of checkpoints.result){
            if(!isValidStoredRow(row,owner)){resolve([]);return;}
            if(row.activityType==='game_ide_draft'){
              const lease=generationLease(row.state);
              if(lease)live.add(lease);
            }
          }
          const candidates=(marks.result as unknown[]).filter((raw):raw is RetiredDraftLease=>{
            if(!raw||typeof raw!=='object')return false;
            const m=raw as Partial<RetiredDraftLease>;
            return typeof m.lease==='string'&&/^draft-gen-[a-f0-9-]{36}$/.test(m.lease)&&
              m.key===retiredLeaseKey(owner,m.lease)&&m.released===false&&!live.has(m.lease);
          });
          resolve(candidates);
        }catch(error){reject(error);}
      };
      tx.onabort=()=>reject(tx.error??new Error('Unable to inspect retired draft leases.'));
    });
    let count=0;
    for(const marker of pending){
      try{
        // Releasing the same unique lease twice is harmless. Never delete
        // actual CAS objects here; normal CAS GC still checks other leases.
        await releaseDraftAssetDigests(owner,marker.lease);
        await new Promise<void>((resolve,reject)=>{
          const tx=db.transaction(RECOVERY_STORE_NAME,'readwrite');
          tx.objectStore(RECOVERY_STORE_NAME).put({...marker,released:true});
          tx.oncomplete=()=>resolve();
          tx.onabort=()=>reject(tx.error??new Error('Unable to acknowledge retired draft lease.'));
        });
        count++;
      }catch{/* Leave pending marker for a later retry. */}
    }
    return count;
  }finally{db.close();}
}

export function registerRecoveryFlushHandler(
  handlerId: string,
  handler: (strict: boolean) => void | Promise<void>
): () => void {
  ensureLifecycleFlushBinding();
  flushHandlers.set(handlerId, handler);
  return () => {
    // A stale component cleanup must not remove the newer registered handler.
    if(flushHandlers.get(handlerId)===handler)flushHandlers.delete(handlerId);
  };
}

export async function flushAllRecoveryWrites(strict = false): Promise<void> {
  const handlers = Array.from(flushHandlers.values());
  const priorWrites = Array.from(writeQueues.values());
  const outcomes = await Promise.allSettled([
    ...priorWrites,
    ...handlers.map(fn => Promise.resolve().then(() => fn(strict))),
  ]);
  const trailing = await Promise.allSettled(Array.from(writeQueues.values()));
  if (strict && ((!hasIndexedDb() && handlers.length > 0) ||
      [...outcomes, ...trailing].some(outcome => outcome.status === 'rejected'))) {
    throw new Error('Recovery could not be saved to durable storage.');
  }
}

function stripKey<T>(row: StoredCheckpointRow<T>): RecoveryCheckpoint<T> {
  const {key:_key,sessionQueueRef:_ref,sessionQueueOverhead:_overhead,sessionWriteId:_write,...checkpoint}=row;
  return checkpoint;
}
