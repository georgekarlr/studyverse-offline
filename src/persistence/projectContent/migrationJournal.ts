import type { Database } from 'sql.js';
import {assertOrdinaryBackupAssetIdentity,hasUnexpectedManagedAssetRecords,isProtectedMarketplaceStorageId,ordinaryModuleSql} from '../../marketplace/ordinaryStorageBoundary';
import {isReservedMarketplaceModuleId} from '../../marketplace/moduleIdentity';
import { canonicalizeAssetPath, getUniversalAssetFormatSpec } from '../../engine/runtime/assets/assetFormatRegistry';
import type { AssetRevision } from '../assetRevisionStore';
import { LocalLibraryConflictError, type OfflineSqliteDatabase } from '../sqliteDatabase';
import type { StorageQuotaSnapshot } from './quotaManager';
import { collectOriginProtectedAssetDigests } from './casLeaseRegistry';
import {
  assertValidContentDigest,
  computeContentDigest,
  type ContentObjectBackend,
} from './contentStore';
import {
  assertQuotaForStagedBytes,
  estimateStorageQuota,
  QUOTA_AWARE_MAX_FILE_BYTES,
  QUOTA_AWARE_MAX_PROJECT_FILES,
} from './quotaManager';

export const DEFAULT_MIGRATION_GRACE_MS = 24 * 60 * 60 * 1000;

export interface UniversalAssetManifestEntry {
  readonly path: string;
  readonly mimeType: string;
  readonly byteLength: number;
  readonly digest: string;
  readonly mediaType?: string;
  readonly width?: number;
  readonly height?: number;
}

export interface UniversalAssetManifest {
  readonly schemaVersion: 1;
  readonly moduleId: string;
  readonly revision: string;
  readonly storageBackend: ContentObjectBackend['backendKind'];
  readonly totalBytes: number;
  readonly entries: readonly UniversalAssetManifestEntry[];
  readonly updatedAt: string;
}

export interface UniversalAssetCommitInput {
  readonly path: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
  readonly mediaType?: string;
  readonly width?: number;
  readonly height?: number;
}

export interface AssetGarbageCollectionResult {
  readonly scannedObjects: number;
  readonly preservedObjects: number;
  readonly deletedObjects: number;
  readonly reclaimedBytes: number;
  readonly purgedTempFiles: number;
  readonly cleanupDeferred?: boolean;
}

export interface StorageQuotaReport {
  readonly quota: StorageQuotaSnapshot;
  readonly manifestCount: number;
  readonly trackedFileCount: number;
  readonly trackedBytes: number;
  readonly casObjectCount: number;
  readonly pendingMigrations: number;
  readonly storageBackend: ContentObjectBackend['backendKind'] | 'unavailable';
}

function parseManifestJson(raw: string): UniversalAssetManifest {
  const parsed=JSON.parse(raw) as UniversalAssetManifest;
  if(!parsed||parsed.schemaVersion!==1||typeof parsed.moduleId!=='string'||!parsed.moduleId||typeof parsed.revision!=='string'||!parsed.revision||!['opfs','indexeddb','memory'].includes(parsed.storageBackend)||!Array.isArray(parsed.entries)||parsed.entries.length>QUOTA_AWARE_MAX_PROJECT_FILES||!Number.isFinite(Date.parse(parsed.updatedAt)))throw Error('Invalid saved asset manifest.');
  const seen=new Set<string>();let bytes=0;
  for(const entry of parsed.entries){
    if(!entry||typeof entry.path!=='string'||canonicalizeAssetPath(entry.path)!==entry.path||seen.has(entry.path.toLowerCase())||getUniversalAssetFormatSpec(entry.path).mimeType!==entry.mimeType||!Number.isSafeInteger(entry.byteLength)||entry.byteLength<=0||entry.byteLength>QUOTA_AWARE_MAX_FILE_BYTES)throw Error('Invalid saved asset manifest entry.');
    assertValidContentDigest(entry.digest);seen.add(entry.path.toLowerCase());bytes+=entry.byteLength;
    if(!Number.isSafeInteger(bytes))throw Error('Invalid saved asset manifest size.');
  }
  if(bytes!==parsed.totalBytes)throw Error('Saved asset manifest size mismatch.');
  return parsed;
}

export function readUniversalAssetManifest(
  db: Database,
  moduleId: string
): UniversalAssetManifest | null {
  assertOrdinaryBackupAssetIdentity(db,moduleId);
  const rows = db.exec(
    'SELECT manifest_json FROM project_asset_manifests WHERE module_id = ?',
    [moduleId]
  );
  const raw = rows[0]?.values[0]?.[0];
  if (typeof raw !== 'string') return null;
  const manifest=parseManifestJson(raw);
  if(manifest.moduleId!==moduleId)throw Error('Saved asset manifest ownership mismatch.');
  return manifest;
}

export function listUniversalAssetManifests(db: Database): UniversalAssetManifest[] {
  const rows = db.exec(
    'SELECT manifest_json FROM project_asset_manifests ORDER BY module_id ASC'
  );
  const out: UniversalAssetManifest[] = [];
  for (const row of rows[0]?.values ?? []) {
    const parsed = parseManifestJson(String(row[0] ?? ''));
    if (parsed) out.push(parsed);
  }
  return out;
}

export function collectReferencedAssetDigests(db: Database, nowMs = Date.now()): Set<string> {
  const referenced = new Set<string>();

  for (const manifest of listUniversalAssetManifests(db)) {
    for (const entry of manifest.entries) {
      try {
        referenced.add(assertValidContentDigest(entry.digest));
      } catch {
        // Ignore malformed legacy entry without blowing up GC scan
      }
    }
  }

  const journalRows = db.exec(
    "SELECT state, staged_digests_json, grace_until FROM asset_migration_journal WHERE state IN ('staging', 'verified')"
  );
  for (const row of journalRows[0]?.values ?? []) {
    const state = String(row[0] ?? '');
    const graceUntilRaw = row[2] ? String(row[2]) : null;
    const graceExpired =
      state === 'verified' && graceUntilRaw !== null && Date.parse(graceUntilRaw) <= nowMs;
    if (graceExpired) continue;
    try {
      const list = JSON.parse(String(row[1] ?? '[]'));
      if (Array.isArray(list)) {
        for (const item of list) {
          if (typeof item === 'string') {
            referenced.add(assertValidContentDigest(item));
          }
        }
      }
    } catch {
      // ignore corrupted journal digest list
    }
  }

  return referenced;
}

async function verifyStagedEntries(
  contentStore: ContentObjectBackend,
  entries: readonly UniversalAssetManifestEntry[],
  failOnMissing = true
): Promise<void> {
  for (const entry of entries) {
    const bytes = await contentStore.getBytes(entry.digest);
    if (!bytes) {
      if (failOnMissing) {
        throw new Error(`Staged asset missing from local content store: ${entry.path}`);
      }
      continue;
    }
    if (bytes.byteLength !== entry.byteLength) {
      throw new Error(`Staged asset byte length mismatch for ${entry.path}.`);
    }
  }
}

export async function commitUniversalAssetManifest(options: {
  sqlite: OfflineSqliteDatabase;
  contentStore: ContentObjectBackend;
  moduleId: string;
  expectedRevision: string | null;
  assets: readonly UniversalAssetCommitInput[];
  nextRevision?: string;
  deleteWhenEmpty?: boolean;
  reuseFromManifest?: UniversalAssetManifest | null;
  assertSourceCompatibility?: (db: Database, paths: readonly string[]) => void;
}): Promise<UniversalAssetManifest> {
  const { sqlite, contentStore, moduleId, expectedRevision } = options;
  assertOrdinaryBackupAssetIdentity(sqlite.raw,moduleId);
  const inputAssets = options.assets;

  if (inputAssets.length > QUOTA_AWARE_MAX_PROJECT_FILES) {
    throw new Error(
      `Project exceeds the defensive asset count bound (${QUOTA_AWARE_MAX_PROJECT_FILES} files).`
    );
  }

  const seenPaths = new Set<string>();
  let totalBytes = 0;
  for (const asset of inputAssets) {
    if (!(asset.bytes instanceof Uint8Array) || !asset.bytes.byteLength || asset.bytes.byteLength > QUOTA_AWARE_MAX_FILE_BYTES) {
      throw new Error(
        `Asset "${asset.path}" exceeds the single-file safety limit (${QUOTA_AWARE_MAX_FILE_BYTES} bytes).`
      );
    }
    if(canonicalizeAssetPath(asset.path)!==asset.path||getUniversalAssetFormatSpec(asset.path).mimeType!==asset.mimeType)throw Error('Invalid asset path or MIME type.');
    const lower = asset.path.toLowerCase();
    if (seenPaths.has(lower)) {
      throw new Error(`Duplicate asset path collision: "${asset.path}".`);
    }
    seenPaths.add(lower);
    totalBytes += asset.bytes.byteLength;
  }

  const reusableManifest =
    options.reuseFromManifest &&
    options.reuseFromManifest.moduleId === moduleId &&
    options.reuseFromManifest.storageBackend === contentStore.backendKind
      ? options.reuseFromManifest
      : null;
  const reusableByPath = new Map<string, UniversalAssetManifestEntry>();
  if (reusableManifest) {
    for (const entry of reusableManifest.entries) {
      reusableByPath.set(entry.path, entry);
    }
  }

  const plannedDigests = await Promise.all(inputAssets.map((asset) => computeContentDigest(asset.bytes)));
  const reusableFlags = await Promise.all(
    inputAssets.map(async (asset, index) => {
      const prev = reusableByPath.get(asset.path);
      if (
        !prev ||
        prev.mimeType !== asset.mimeType ||
        prev.byteLength !== asset.bytes.byteLength ||
        prev.digest !== plannedDigests[index] ||
        prev.width !== asset.width ||
        prev.height !== asset.height
      ) {
        return false;
      }
      const stat = await contentStore.stat(prev.digest);
      return Boolean(stat && stat.byteLength === asset.bytes.byteLength);
    })
  );

  // Snapshot only newly staged objects; reused digests skip writes completely.
  let additionalStageBytes = 0;
  const stagedInputs = inputAssets.map((asset, index) => {
    if (reusableFlags[index]) {
      return { ...asset, bytes: asset.bytes, reused: true };
    }
    additionalStageBytes += asset.bytes.byteLength;
    return { ...asset, bytes: Uint8Array.from(asset.bytes), reused: false };
  });
  await assertQuotaForStagedBytes(additionalStageBytes);

  const targetRevision = options.nextRevision ?? crypto.randomUUID();
  const journalId = `amj_${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();

  await sqlite.runInTransaction((db) => {
    assertOrdinaryBackupAssetIdentity(db,moduleId);
    const current = readUniversalAssetManifest(db, moduleId)?.revision ?? null;
    if (current !== expectedRevision) {
      throw new LocalLibraryConflictError();
    }
    db.run(
      `INSERT INTO asset_migration_journal
        (id, module_id, source_revision, target_revision, state, staged_digests_json, grace_until, error_text, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'staging', ?, NULL, NULL, ?, ?)`,
      [journalId, moduleId, expectedRevision, targetRevision, JSON.stringify(plannedDigests), createdAt, createdAt]
    );
  });

  const manifestEntries: UniversalAssetManifestEntry[] = [];
  const entriesToVerify: UniversalAssetManifestEntry[] = [];
  const stagedDigests: string[] = [];

  try {
    for (const [index, asset] of stagedInputs.entries()) {
      const expectedDigest = plannedDigests[index];
      let byteLength = asset.bytes.byteLength;
      let digest = expectedDigest;
      if (!asset.reused) {
        const put = await contentStore.putBytes(asset.bytes, expectedDigest);
        byteLength = put.byteLength;
        digest = put.digest;
      }
      stagedDigests.push(digest);
      const entry: UniversalAssetManifestEntry = {
        path: asset.path,
        mimeType: asset.mimeType,
        byteLength,
        digest,
        ...(asset.mediaType ? { mediaType: asset.mediaType } : {}),
        ...(asset.width !== undefined ? { width: asset.width } : {}),
        ...(asset.height !== undefined ? { height: asset.height } : {}),
      };
      manifestEntries.push(entry);
      if (!asset.reused) {
        entriesToVerify.push(entry);
      }
    }

    if (entriesToVerify.length > 0) {
      await verifyStagedEntries(contentStore, entriesToVerify, true);
    }

    const verifiedAt = new Date().toISOString();
    const manifest: UniversalAssetManifest = {
      schemaVersion: 1,
      moduleId,
      revision: targetRevision,
      storageBackend: contentStore.backendKind,
      totalBytes,
      entries: manifestEntries,
      updatedAt: verifiedAt,
    };
    const serializedManifest = JSON.stringify(manifest);

    await sqlite.runInTransaction((db) => {
      assertOrdinaryBackupAssetIdentity(db,moduleId);
      const current = readUniversalAssetManifest(db, moduleId)?.revision ?? null;
      if (current !== expectedRevision) {
        throw new LocalLibraryConflictError();
      }
      const staging = db.exec("SELECT state FROM asset_migration_journal WHERE id=?",[journalId])[0]?.values[0]?.[0];
      if(staging!=='staging')throw new LocalLibraryConflictError();
      if (options.assertSourceCompatibility) {
        options.assertSourceCompatibility(
          db,
          manifestEntries.map((entry) => entry.path)
        );
      }

      if(options.deleteWhenEmpty && !manifestEntries.length) db.run('DELETE FROM project_asset_manifests WHERE module_id=?',[moduleId]);
      else db.run(
        `INSERT INTO project_asset_manifests
          (module_id, revision, manifest_json, total_bytes, file_count, storage_backend, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(module_id) DO UPDATE SET
           revision = excluded.revision,
           manifest_json = excluded.manifest_json,
           total_bytes = excluded.total_bytes,
           file_count = excluded.file_count,
           storage_backend = excluded.storage_backend,
           updated_at = excluded.updated_at`,
        [
          moduleId,
          targetRevision,
          serializedManifest,
          totalBytes,
          manifestEntries.length,
          contentStore.backendKind,
          verifiedAt,
        ]
      );

      db.run(
        `UPDATE asset_migration_journal
         SET state = 'committed', staged_digests_json = ?, error_text = NULL, updated_at = ?
         WHERE id = ?`,
        [JSON.stringify(stagedDigests), verifiedAt, journalId]
      );
    });

    return manifest;
  } catch (err) {
    const errorText = err instanceof Error ? err.message : String(err);
    const failedAt = new Date().toISOString();
    try {
      await sqlite.runInTransaction((db) => {
        assertOrdinaryBackupAssetIdentity(db,moduleId);
        db.run(
          `UPDATE asset_migration_journal
           SET state = 'rolled_back', staged_digests_json = ?, error_text = ?, updated_at = ?
           WHERE id = ? AND state IN ('staging', 'verified')`,
          [JSON.stringify(stagedDigests), errorText.slice(0, 500), failedAt, journalId]
        );
      });
    } catch {
      // Best-effort rollback annotation; startup recovery will roll back stale staging entries
    }
    throw err;
  }
}

export async function migrateLegacyVanillaRevisions(options: {
  sqlite: OfflineSqliteDatabase;
  contentStore: ContentObjectBackend;
  readLegacyRevision: (moduleId: string) => Promise<AssetRevision | null>;
  gracePeriodMs?: number;
  nowMs?: number;
}): Promise<{ migrated: string[]; skippedNonVanilla: string[]; failed: Array<{ moduleId: string; error: string }> }> {
  const { sqlite, contentStore, readLegacyRevision } = options;
  const nowMs = options.nowMs ?? Date.now();
  const gracePeriodMs = options.gracePeriodMs ?? DEFAULT_MIGRATION_GRACE_MS;

  const candidates = sqlite.raw.exec(
    `SELECT r.module_id, r.revision, m.framework
     FROM game_asset_refs r
     JOIN game_modules m ON m.id = r.module_id
     LEFT JOIN project_asset_manifests pam ON pam.module_id = r.module_id
     WHERE pam.module_id IS NULL OR (pam.revision <> r.revision AND EXISTS (
       SELECT 1 FROM asset_migration_journal j WHERE j.module_id=r.module_id
         AND j.target_revision=pam.revision AND j.source_revision=j.target_revision
         AND j.state IN ('verified','committed')
     ))
     ORDER BY r.module_id ASC`
  )[0]?.values ?? [];

  const migrated: string[] = [];
  const skippedNonVanilla: string[] = [];
  const failed: Array<{ moduleId: string; error: string }> = [];

  for (const row of candidates) {
    const moduleId = String(row[0] ?? '');
    const legacyRevisionId = String(row[1] ?? '');
    const framework = String(row[2] ?? 'vanilla');

    // Do not read or annotate protected legacy evidence as an editable project.
    if(isProtectedMarketplaceStorageId(sqlite.raw,moduleId)){
      failed.push({moduleId,error:'Managed game asset records require recovery. Existing data was preserved.'});
      continue;
    }
    // Plan invariant: never migrate non-Vanilla data
    if (framework !== 'vanilla') {
      skippedNonVanilla.push(moduleId);
      continue;
    }

    const journalId = `amj_${crypto.randomUUID()}`;
    const startIso = new Date(nowMs).toISOString();
    const graceUntilIso = new Date(nowMs + gracePeriodMs).toISOString();
    const stagedDigests: string[] = [];

    try {
      const legacy = await readLegacyRevision(moduleId);
      if (!legacy || legacy.revision !== legacyRevisionId) {
        throw new Error(`Legacy asset revision mismatch for ${moduleId}.`);
      }

      const totalBytes = legacy.assets.reduce((sum, item) => sum + item.bytes.byteLength, 0);
      await assertQuotaForStagedBytes(totalBytes);
      const plannedDigests = await Promise.all(legacy.assets.map(asset => computeContentDigest(asset.bytes)));

      await sqlite.runInTransaction((db) => {
        assertOrdinaryBackupAssetIdentity(db,moduleId);
        const currentLegacy = db.exec('SELECT revision FROM game_asset_refs WHERE module_id = ?', [moduleId])[0]?.values[0]?.[0];
        if (currentLegacy !== legacyRevisionId) throw new LocalLibraryConflictError();
        const existing = readUniversalAssetManifest(db,moduleId);
        if (existing) {
          const isOldMirror = existing.revision !== legacyRevisionId && Boolean(db.exec(
            "SELECT 1 FROM asset_migration_journal WHERE module_id=? AND source_revision=target_revision AND target_revision=? AND state IN ('verified','committed') LIMIT 1",
            [moduleId,existing.revision]
          )[0]?.values.length);
          if (!isOldMirror) throw new LocalLibraryConflictError();
        }
        db.run(
          `INSERT INTO asset_migration_journal
            (id, module_id, source_revision, target_revision, state, staged_digests_json, grace_until, error_text, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'staging', ?, ?, NULL, ?, ?)`,
          [journalId, moduleId, legacyRevisionId, legacyRevisionId, JSON.stringify(plannedDigests), graceUntilIso, startIso, startIso]
        );
      });

      const entries: UniversalAssetManifestEntry[] = [];
      for (const [index, asset] of legacy.assets.entries()) {
        const put = await contentStore.putBytes(asset.bytes, plannedDigests[index]);
        stagedDigests.push(put.digest);
        entries.push({
          path: asset.descriptor.path,
          mimeType: asset.descriptor.mediaType,
          byteLength: put.byteLength,
          digest: put.digest,
          mediaType: asset.descriptor.mediaType,
        });
      }

      await verifyStagedEntries(contentStore, entries, true);

      const verifiedIso = new Date(nowMs).toISOString();
      const manifest: UniversalAssetManifest = {
        schemaVersion: 1,
        moduleId,
        revision: legacyRevisionId,
        storageBackend: contentStore.backendKind,
        totalBytes,
        entries,
        updatedAt: verifiedIso,
      };
      const manifestJson = JSON.stringify(manifest);

      await sqlite.runInTransaction((db) => {
        assertOrdinaryBackupAssetIdentity(db,moduleId);
        // Non-destructive: retain original game_asset_refs row while recording verified manifest & grace window.
        const currentLegacy = db.exec('SELECT revision FROM game_asset_refs WHERE module_id = ?', [moduleId])[0]?.values[0]?.[0];
        if (currentLegacy !== legacyRevisionId) throw new LocalLibraryConflictError();
        const existing = readUniversalAssetManifest(db,moduleId);
        if (existing) {
          const isOldMirror = existing.revision !== legacyRevisionId && Boolean(db.exec(
            "SELECT 1 FROM asset_migration_journal WHERE module_id=? AND source_revision=target_revision AND target_revision=? AND state IN ('verified','committed') LIMIT 1",
            [moduleId,existing.revision]
          )[0]?.values.length);
          if (!isOldMirror) throw new LocalLibraryConflictError();
        }
        db.run(
          `UPDATE asset_migration_journal
           SET state = 'verified', staged_digests_json = ?, grace_until = ?, updated_at = ?
           WHERE id = ?`,
          [JSON.stringify(stagedDigests), graceUntilIso, verifiedIso, journalId]
        );
        db.run(
          `INSERT OR REPLACE INTO project_asset_manifests
            (module_id, revision, manifest_json, total_bytes, file_count, storage_backend, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            moduleId,
            legacyRevisionId,
            manifestJson,
            totalBytes,
            entries.length,
            contentStore.backendKind,
            verifiedIso,
          ]
        );
      });

      migrated.push(moduleId);
    } catch (err) {
      const errorText = err instanceof Error ? err.message : String(err);
      const failIso = new Date(nowMs).toISOString();
      failed.push({ moduleId, error: errorText });
      try {
        await sqlite.runInTransaction((db) => {
          assertOrdinaryBackupAssetIdentity(db,moduleId);
          db.run(
            `UPDATE asset_migration_journal
             SET state = 'rolled_back', staged_digests_json = ?, error_text = ?, updated_at = ?
             WHERE id = ?`,
            [JSON.stringify(stagedDigests), errorText.slice(0, 500), failIso, journalId]
          );
        });
      } catch {
        // ignore rollback update failure
      }
    }
  }

  return { migrated, skippedNonVanilla, failed };
}

export async function recoverIncompleteAssetMigrations(options: {
  sqlite: OfflineSqliteDatabase;
  contentStore: ContentObjectBackend;
  nowMs?: number;
  purgeTempFilesMaxAgeMs?: number;
}): Promise<{ rolledBackCount: number; finalizedCount: number; purgedTempFiles: number }> {
  const { sqlite, contentStore } = options;
  const nowMs = options.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  let rolledBackCount = 0;
  let finalizedCount = 0;
  // Verify grace-period mirrors before finalizing. A missing/corrupt mirror can be rebuilt
  // from its still-authoritative legacy revision; never delete the original bytes.
  const verified = new Map<string, { revision: string; valid: boolean }>();
  const candidates =
    sqlite.raw.exec(
      "SELECT module_id,target_revision FROM asset_migration_journal WHERE state='verified' AND grace_until<=?",
      [nowIso]
    )[0]?.values ?? [];
  for (const row of candidates) {
    const moduleId = String(row[0]),
      revision = String(row[1]);
    if(isProtectedMarketplaceStorageId(sqlite.raw,moduleId))continue;
    const manifest = readUniversalAssetManifest(sqlite.raw, moduleId);
    if (!manifest || manifest.revision !== revision || manifest.storageBackend !== contentStore.backendKind) {
      continue;
    }
    try {
      await verifyStagedEntries(contentStore, manifest.entries, true);
      verified.set(moduleId, { revision, valid: true });
    } catch {
      verified.set(moduleId, { revision, valid: false });
    }
  }

  await sqlite.runInTransaction((db) => {
    const staleStaging =
      db.exec(
        `SELECT id FROM asset_migration_journal WHERE state = 'staging' AND updated_at <= ?
          AND ${ordinaryModuleSql('asset_migration_journal.module_id')}`,
        [new Date(nowMs - DEFAULT_MIGRATION_GRACE_MS).toISOString()]
      )[0]?.values ?? [];
    for (const row of staleStaging) {
      db.run(
        `UPDATE asset_migration_journal
         SET state = 'rolled_back', error_text = 'Recovered uncommitted staging on startup', updated_at = ?
         WHERE id = ?`,
        [nowIso, String(row[0])]
      );
      rolledBackCount++;
    }

    const verifiedRows =
      db.exec("SELECT id, module_id, target_revision, grace_until FROM asset_migration_journal WHERE state = 'verified'")[0]
        ?.values ?? [];
    for (const row of verifiedRows) {
      const id = String(row[0]);
      const moduleId = String(row[1]);
      if(isProtectedMarketplaceStorageId(db,moduleId))continue;
      const targetRev = String(row[2]);
      const graceUntil = row[3] ? Date.parse(String(row[3])) : 0;
      if (graceUntil <= nowMs) {
        const manifest = readUniversalAssetManifest(db, moduleId);
        if (manifest && manifest.revision === targetRev) {
          const check = verified.get(moduleId);
          if (!check || check.revision !== targetRev) continue;
          if (!check.valid) {
            const legacy = db.exec('SELECT revision FROM game_asset_refs WHERE module_id=?', [moduleId])[0]?.values[0]?.[0];
            if (legacy !== targetRev) continue; // no known recovery source: preserve the manifest
            db.run('DELETE FROM project_asset_manifests WHERE module_id=? AND revision=?', [moduleId, targetRev]);
            db.run(
              "UPDATE asset_migration_journal SET state='rolled_back',error_text='Mirror integrity check failed; original retained',updated_at=? WHERE id=?",
              [nowIso, id]
            );
            rolledBackCount++;
            continue;
          }
          db.run(`UPDATE asset_migration_journal SET state = 'committed', updated_at = ? WHERE id = ?`, [nowIso, id]);
          finalizedCount++;
        } else {
          db.run(
            "UPDATE asset_migration_journal SET state='rolled_back', error_text='Superseded migration mirror', updated_at=? WHERE id=?",
            [nowIso, id]
          );
          rolledBackCount++;
        }
      }
    }
  });

  const purgedTempFiles = hasUnexpectedManagedAssetRecords(sqlite.raw)?0:
    (await contentStore.purgeStaleTempFiles?.(options.purgeTempFilesMaxAgeMs)) ?? 0;
  return { rolledBackCount, finalizedCount, purgedTempFiles };
}

export async function runSafeAssetGarbageCollection(options: {
  sqlite: OfflineSqliteDatabase;
  contentStore: ContentObjectBackend;
  nowMs?: number;
  workspaceId?: string;
  protectedDigests?: Iterable<string>;
  purgeTempFilesMaxAgeMs?: number;
}): Promise<AssetGarbageCollectionResult> {
  const { sqlite, contentStore } = options;
  const nowMs = options.nowMs ?? Date.now();
  const stored = await contentStore.listDigests();
  const deferred=():AssetGarbageCollectionResult=>({scannedObjects:stored.length,preservedObjects:stored.length,
    deletedObjects:0,reclaimedBytes:0,purgedTempFiles:0,cleanupDeferred:true});
  if(hasUnexpectedManagedAssetRecords(sqlite.raw))return deferred();
  const referenced = collectReferencedAssetDigests(sqlite.raw, nowMs);

  if (options.protectedDigests) {
    for (const d of options.protectedDigests) {
      try {
        referenced.add(assertValidContentDigest(d));
      } catch {
        // ignore invalid caller-supplied digest
      }
    }
  }

  try {
    const originLeases = await collectOriginProtectedAssetDigests({
      nowMs,
      excludeWorkspaceId: options.workspaceId ?? sqlite.workspaceId,
    });
    for (const d of originLeases.digests) {
      referenced.add(d);
    }
  } catch {
    if (contentStore.backendKind !== 'memory') {
      return {
        scannedObjects: stored.length,
        preservedObjects: stored.length,
        deletedObjects: 0,
        reclaimedBytes: 0,
        purgedTempFiles: 0,
        cleanupDeferred: true,
      };
    }
  }

  if(hasUnexpectedManagedAssetRecords(sqlite.raw))return deferred();
  const purgedTempFiles = (await contentStore.purgeStaleTempFiles?.(options.purgeTempFilesMaxAgeMs)) ?? 0;

  let deletedObjects = 0;
  let preservedObjects = 0;
  let reclaimedBytes = 0;

  for (const digest of stored) {
    if(hasUnexpectedManagedAssetRecords(sqlite.raw))return {scannedObjects:stored.length,
      preservedObjects:stored.length-deletedObjects,deletedObjects,reclaimedBytes,purgedTempFiles,cleanupDeferred:true};
    if (referenced.has(digest)) {
      preservedObjects++;
      continue;
    }
    const stat = await contentStore.stat(digest);
    if(hasUnexpectedManagedAssetRecords(sqlite.raw))return {scannedObjects:stored.length,
      preservedObjects:stored.length-deletedObjects,deletedObjects,reclaimedBytes,purgedTempFiles,cleanupDeferred:true};
    const deleted = await contentStore.delete(digest);
    if (deleted) {
      deletedObjects++;
      reclaimedBytes += stat?.byteLength ?? 0;
    }
  }

  return {
    scannedObjects: stored.length,
    preservedObjects,
    deletedObjects,
    reclaimedBytes,
    purgedTempFiles,
  };
}

export async function stageVerifiedUniversalAssets(options: {
  contentStore: ContentObjectBackend;
  moduleId: string;
  targetRevision: string;
  assets: readonly UniversalAssetCommitInput[];
  reuseFromManifest?: UniversalAssetManifest | null;
}): Promise<UniversalAssetManifest> {
  const { contentStore, moduleId, targetRevision } = options;
  // Detached staging has no database; callers must also check the registry
  // and installation identity at their authoritative transaction boundary.
  if(isReservedMarketplaceModuleId(moduleId))throw Error('Managed game assets cannot be staged as editable projects.');
  if (options.assets.length > QUOTA_AWARE_MAX_PROJECT_FILES) {
    throw new Error(`Project exceeds the defensive asset count bound (${QUOTA_AWARE_MAX_PROJECT_FILES} files).`);
  }
  const seenPaths = new Set<string>();
  let totalBytes = 0;
  for (const asset of options.assets) {
    if (!(asset.bytes instanceof Uint8Array) || !asset.bytes.byteLength || asset.bytes.byteLength > QUOTA_AWARE_MAX_FILE_BYTES) {
      throw new Error(`Asset "${asset.path}" exceeds the single-file safety limit (${QUOTA_AWARE_MAX_FILE_BYTES} bytes).`);
    }
    if (canonicalizeAssetPath(asset.path) !== asset.path || getUniversalAssetFormatSpec(asset.path).mimeType !== asset.mimeType) {
      throw Error('Invalid asset path or MIME type.');
    }
    const lower = asset.path.toLowerCase();
    if (seenPaths.has(lower)) {
      throw new Error(`Duplicate asset path collision: "${asset.path}".`);
    }
    seenPaths.add(lower);
    totalBytes += asset.bytes.byteLength;
  }

  const reusableManifest =
    options.reuseFromManifest &&
    options.reuseFromManifest.moduleId === moduleId &&
    options.reuseFromManifest.storageBackend === contentStore.backendKind
      ? options.reuseFromManifest
      : null;
  const reusableByPath = new Map<string, UniversalAssetManifestEntry>();
  if (reusableManifest) {
    for (const entry of reusableManifest.entries) {
      reusableByPath.set(entry.path, entry);
    }
  }

  const plannedDigests = await Promise.all(options.assets.map((asset) => computeContentDigest(asset.bytes)));
  const reusableFlags = await Promise.all(
    options.assets.map(async (asset, index) => {
      const prev = reusableByPath.get(asset.path);
      if (
        !prev ||
        prev.mimeType !== asset.mimeType ||
        prev.byteLength !== asset.bytes.byteLength ||
        prev.digest !== plannedDigests[index] ||
        prev.width !== asset.width ||
        prev.height !== asset.height
      ) {
        return false;
      }
      const stat = await contentStore.stat(prev.digest);
      return Boolean(stat && stat.byteLength === asset.bytes.byteLength);
    })
  );

  let additionalStageBytes = 0;
  const snapshot = options.assets.map((asset, index) => {
    if (reusableFlags[index]) {
      return { ...asset, bytes: asset.bytes, reused: true };
    }
    additionalStageBytes += asset.bytes.byteLength;
    return { ...asset, bytes: Uint8Array.from(asset.bytes), reused: false };
  });
  await assertQuotaForStagedBytes(additionalStageBytes);
  const manifestEntries: UniversalAssetManifestEntry[] = [];
  const entriesToVerify: UniversalAssetManifestEntry[] = [];

  for (const [index, asset] of snapshot.entries()) {
    const expectedDigest = plannedDigests[index];
    let byteLength = asset.bytes.byteLength;
    let digest = expectedDigest;
    if (!asset.reused) {
      const put = await contentStore.putBytes(asset.bytes, expectedDigest);
      byteLength = put.byteLength;
      digest = put.digest;
    }
    const entry: UniversalAssetManifestEntry = {
      path: asset.path,
      mimeType: asset.mimeType,
      byteLength,
      digest,
      ...(asset.mediaType ? { mediaType: asset.mediaType } : {}),
      ...(asset.width !== undefined ? { width: asset.width } : {}),
      ...(asset.height !== undefined ? { height: asset.height } : {}),
    };
    manifestEntries.push(entry);
    if (!asset.reused) {
      entriesToVerify.push(entry);
    }
  }

  if (entriesToVerify.length > 0) {
    await verifyStagedEntries(contentStore, entriesToVerify, true);
  }
  return {
    schemaVersion: 1,
    moduleId,
    revision: targetRevision,
    storageBackend: contentStore.backendKind,
    totalBytes,
    entries: manifestEntries,
    updatedAt: new Date().toISOString(),
  };
}

export async function getStorageQuotaReport(
  db: Database,
  contentStore?: ContentObjectBackend | null
): Promise<StorageQuotaReport> {
  const summaryRow = db.exec(
    'SELECT COUNT(*), COALESCE(SUM(file_count), 0), COALESCE(SUM(total_bytes), 0) FROM project_asset_manifests'
  )[0]?.values[0];
  const pendingRow = db.exec(
    "SELECT COUNT(*) FROM asset_migration_journal WHERE state IN ('staging', 'verified')"
  )[0]?.values[0];

  const quota = await estimateStorageQuota();
  let casObjectCount = 0;
  if (contentStore) {
    try {
      casObjectCount = (await contentStore.listDigests()).length;
    } catch {
      casObjectCount = 0;
    }
  }

  return {
    quota,
    manifestCount: Number(summaryRow?.[0] ?? 0),
    trackedFileCount: Number(summaryRow?.[1] ?? 0),
    trackedBytes: Number(summaryRow?.[2] ?? 0),
    casObjectCount,
    pendingMigrations: Number(pendingRow?.[0] ?? 0),
    storageBackend: contentStore?.backendKind ?? 'unavailable',
  };
}
