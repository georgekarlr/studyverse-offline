import { assertValidContentDigest } from './contentStore';

const CAS_LEASE_DB_NAME = 'studyverse_cas_leases_v1';
const CAS_LEASE_STORE = 'leases';
export const DEFAULT_LAUNCH_LEASE_TTL_MS = 4 * 60 * 60 * 1000;

interface WorkspaceLeaseRecord {
  readonly kind: 'workspace';
  readonly workspaceId: string;
  readonly digests: readonly string[];
  readonly updatedAtMs: number;
}

interface LaunchLeaseRecord {
  readonly kind: 'launch';
  readonly launchId: string;
  readonly digests: readonly string[];
  readonly expiresAtMs: number;
}

type CasLeaseRecord = WorkspaceLeaseRecord | LaunchLeaseRecord;

const memoryLeaseRegistry = new Map<string, CasLeaseRecord>();

function normalizeDigestList(digests: Iterable<string>): string[] {
  const unique = new Set<string>();
  for (const item of digests) {
    if (typeof item !== 'string') continue;
    try {
      unique.add(assertValidContentDigest(item));
    } catch {
      // Ignore invalid digest strings defensively
    }
  }
  return Array.from(unique).sort();
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openLeaseDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!hasIndexedDb()) {
      reject(new Error('IndexedDB is unavailable.'));
      return;
    }
    const req = indexedDB.open(CAS_LEASE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CAS_LEASE_STORE)) {
        db.createObjectStore(CAS_LEASE_STORE);
      }
    };
    req.onerror = () => reject(req.error ?? new Error('Unable to open CAS lease registry.'));
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

async function putLeaseRecord(key: string, record: CasLeaseRecord): Promise<void> {
  if (!hasIndexedDb()) {
    memoryLeaseRegistry.set(key, record);
    return;
  }
  const db = await openLeaseDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CAS_LEASE_STORE, 'readwrite');
      tx.objectStore(CAS_LEASE_STORE).put(record, key);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('Failed to write CAS lease record.'));
    });
  } finally {
    db.close();
  }
}

async function deleteLeaseRecord(key: string): Promise<void> {
  if (!hasIndexedDb()) {
    memoryLeaseRegistry.delete(key);
    return;
  }
  const db = await openLeaseDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CAS_LEASE_STORE, 'readwrite');
      tx.objectStore(CAS_LEASE_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('Failed to remove CAS lease record.'));
    });
  } finally {
    db.close();
  }
}

export async function recordWorkspaceAssetDigests(
  workspaceId: string,
  digests: Iterable<string>
): Promise<void> {
  const cleanId = workspaceId.trim();
  if (!cleanId) return;
  const record: WorkspaceLeaseRecord = {
    kind: 'workspace',
    workspaceId: cleanId,
    digests: normalizeDigestList(digests),
    updatedAtMs: Date.now(),
  };
  await putLeaseRecord(`ws:${cleanId}`, record);
}

export async function removeWorkspaceAssetRecord(workspaceId: string): Promise<void> {
  const cleanId = workspaceId.trim();
  if (!cleanId) return;
  await deleteLeaseRecord(`ws:${cleanId}`);
}

export async function acquireLaunchAssetLease(
  launchId: string,
  digests: Iterable<string>,
  ttlMs = DEFAULT_LAUNCH_LEASE_TTL_MS
): Promise<void> {
  const cleanId = launchId.trim();
  if (!cleanId) return;
  const normalized = normalizeDigestList(digests);
  if (normalized.length === 0) return;
  const record: LaunchLeaseRecord = {
    kind: 'launch',
    launchId: cleanId,
    digests: normalized,
    expiresAtMs: Date.now() + Math.max(1_000, ttlMs),
  };
  await putLeaseRecord(`launch:${cleanId}`, record);
}

export async function releaseLaunchAssetLease(launchId: string): Promise<void> {
  const cleanId = launchId.trim();
  if (!cleanId) return;
  await deleteLeaseRecord(`launch:${cleanId}`);
}

export async function collectOriginProtectedAssetDigests(
  options: { nowMs?: number; excludeWorkspaceId?: string } = {}
): Promise<{ digests: Set<string>; workspaceCount: number; activeLaunchCount: number }> {
  const nowMs = options.nowMs ?? Date.now();
  const excludeKey = options.excludeWorkspaceId?.trim()
    ? `ws:${options.excludeWorkspaceId.trim()}`
    : null;
  const digests = new Set<string>();
  let workspaceCount = 0;
  let activeLaunchCount = 0;

  if (!hasIndexedDb()) {
    for (const [key, record] of memoryLeaseRegistry.entries()) {
      if (record.kind === 'workspace') {
        if (excludeKey && key === excludeKey) continue;
        workspaceCount++;
        for (const d of record.digests) digests.add(assertValidContentDigest(d));
      } else if (record.kind === 'launch') {
        if (record.expiresAtMs <= nowMs) {
          memoryLeaseRegistry.delete(key);
          continue;
        }
        activeLaunchCount++;
        for (const d of record.digests) digests.add(assertValidContentDigest(d));
      }
    }
    return { digests, workspaceCount, activeLaunchCount };
  }

  const db = await openLeaseDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(CAS_LEASE_STORE, 'readwrite');
      const store = tx.objectStore(CAS_LEASE_STORE);
      const keysReq = store.getAllKeys();
      const valsReq = store.getAll();
      let failure: unknown;

      const onBothDone = () => {
        if (keysReq.readyState !== 'done' || valsReq.readyState !== 'done') return;
        try {
          const keys = (keysReq.result as unknown[] | undefined) ?? [];
          const vals = (valsReq.result as CasLeaseRecord[] | undefined) ?? [];
          for (let i = 0; i < keys.length; i++) {
            const key = String(keys[i]);
            const record = vals[i];
            if (!record || typeof record !== 'object') continue;
            if (record.kind === 'workspace') {
              if (excludeKey && key === excludeKey) continue;
              workspaceCount++;
              for (const d of record.digests ?? []) {
                try {
                  digests.add(assertValidContentDigest(d));
                } catch {
                  // ignore corrupted digest entry
                }
              }
            } else if (record.kind === 'launch') {
              if (typeof record.expiresAtMs !== 'number' || record.expiresAtMs <= nowMs) {
                store.delete(key);
                continue;
              }
              activeLaunchCount++;
              for (const d of record.digests ?? []) {
                try {
                  digests.add(assertValidContentDigest(d));
                } catch {
                  // ignore corrupted digest entry
                }
              }
            }
          }
        } catch (err) {
          failure = err;
          tx.abort();
        }
      };

      keysReq.onsuccess = onBothDone;
      valsReq.onsuccess = onBothDone;
      tx.oncomplete = () => resolve({ digests, workspaceCount, activeLaunchCount });
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('Unable to inspect CAS lease registry.'));
    });
  } finally {
    db.close();
  }
}

export async function clearCasLeaseRegistryForTests(): Promise<void> {
  memoryLeaseRegistry.clear();
  if (!hasIndexedDb()) return;
  const db = await openLeaseDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CAS_LEASE_STORE, 'readwrite');
      tx.objectStore(CAS_LEASE_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('Failed to clear CAS lease registry.'));
    });
  } finally {
    db.close();
  }
}
