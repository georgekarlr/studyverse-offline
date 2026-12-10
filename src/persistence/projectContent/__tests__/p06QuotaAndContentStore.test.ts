import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertQuotaForStagedBytes,
  estimateStorageQuota,
  FALLBACK_CONSERVATIVE_MAX_IMPORT_BYTES,
  isQuotaExceededError,
  normalizeStorageError,
} from '../quotaManager';
import {
  computeContentDigest,
  MemoryContentObjectBackend,
} from '../contentStore';
import {
  collectReferencedAssetDigests,
  commitUniversalAssetManifest,
  getStorageQuotaReport,
  migrateLegacyVanillaRevisions,
  readUniversalAssetManifest,
  recoverIncompleteAssetMigrations,
  runSafeAssetGarbageCollection,
} from '../migrationJournal';
import {
  LocalLibraryConflictError,
  MemoryPersistenceBackend,
  OfflineSqliteDatabase,
} from '../../sqliteDatabase';

test('P06: quota manager uses conservative fallback when storage API is absent and enforces headroom', async () => {
  const fallback = await estimateStorageQuota({
    estimateFn: undefined,
    persistedFn: undefined,
  });
  assert.equal(fallback.source, 'conservative_fallback');
  assert.equal(fallback.effectiveAvailableBytes, null);
  assert.equal(fallback.maxRecommendedImportBytes, FALLBACK_CONSERVATIVE_MAX_IMPORT_BYTES);

  await assert.rejects(
    () =>
      assertQuotaForStagedBytes(FALLBACK_CONSERVATIVE_MAX_IMPORT_BYTES + 1, {
        existingSnapshot: fallback,
      }),
    /bounded to/i
  );

  const estimated = await estimateStorageQuota({
    reservationBytes: 1024,
    estimateFn: async () => ({ quota: 10_000, usage: 4_000 }),
    persistedFn: async () => true,
  });
  assert.equal(estimated.source, 'browser_estimate');
  assert.equal(estimated.persisted, true);
  assert.equal(estimated.effectiveAvailableBytes, 4_976);

  await assert.rejects(
    () => assertQuotaForStagedBytes(5_000, { existingSnapshot: estimated }),
    /Insufficient browser storage quota/i
  );

  assert.equal(isQuotaExceededError({ name: 'QuotaExceededError' }), true);
  const normalized = normalizeStorageError({ name: 'QuotaExceededError' }, 'staging assets');
  assert.match(normalized.message, /quota was exceeded while staging assets/i);
});

test('P06: content-addressed store deduplicates, streams, and rejects hash mismatches', async () => {
  const store = new MemoryContentObjectBackend();
  const payload = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const expectedDigest = await computeContentDigest(payload);

  const first = await store.putBytes(payload);
  assert.equal(first.digest, expectedDigest);
  assert.equal(first.deduplicated, false);

  const second = await store.putBytes(payload);
  assert.equal(second.digest, expectedDigest);
  assert.equal(second.deduplicated, true);

  await assert.rejects(
    () => store.putBytes(payload, 'sha256:' + 'f'.repeat(64)),
    /Content integrity mismatch/i
  );

  const roundTrip = await store.getBytes(expectedDigest);
  assert.deepEqual(roundTrip, payload);

  const streamPayload = new Uint8Array([9, 8, 7, 6]);
  const streamPut = await store.putStream(
    new ReadableStream({
      start(ctrl) {
        ctrl.enqueue(streamPayload.subarray(0, 2));
        ctrl.enqueue(streamPayload.subarray(2));
        ctrl.close();
      },
    })
  );
  const outStream = await store.getStream(streamPut.digest);
  assert.ok(outStream);
  const reader = outStream.getReader();
  const collected: number[] = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    collected.push(...value);
  }
  assert.deepEqual(Uint8Array.from(collected), streamPayload);
});

test('P06: migration 015 manifests, CAS concurrency, Vanilla migration, recovery, and GC', async () => {
  const sqlite = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  const contentStore = new MemoryContentObjectBackend();

  await sqlite.runInTransaction((db) => {
    db.run(
      `INSERT INTO game_modules
        (id, name, bundle_name, description, game_type, framework, supported_types_json, source_code, entry_file, files_json, installed, is_builtin, created_at, updated_at)
       VALUES (?, ?, ?, '', 'standard_study', ?, '["flashcard"]', 'export function renderGame(){}', 'src/main.js', '[]', 0, 0, ?, ?)`,
      ['mod_vanilla', 'Vanilla Game', 'VanillaGame', 'vanilla', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z']
    );
    db.run(
      `INSERT INTO game_modules
        (id, name, bundle_name, description, game_type, framework, supported_types_json, source_code, entry_file, files_json, installed, is_builtin, created_at, updated_at)
       VALUES (?, ?, ?, '', 'standard_study', ?, '["flashcard"]', 'export function renderGame(){}', 'src/main.js', '[]', 0, 0, ?, ?)`,
      ['mod_other', 'Non-Vanilla', 'OtherGame', 'react', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z']
    );
  });

  const minimalPng = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
    0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54,
    0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4,
    0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
  ]);
  const testBudget = { maxFiles: 10, maxFileBytes: 1024 * 1024, maxTotalBytes: 2 * 1024 * 1024 };
  const legacyVanillaRev = await sqlite.replaceProjectAssets(
    'mod_vanilla',
    null,
    [{ path: 'assets/tex.png', bytes: minimalPng }],
    testBudget
  );
  await sqlite.replaceProjectAssets(
    'mod_other',
    null,
    [{ path: 'assets/bad.png', bytes: minimalPng }],
    testBudget
  );
  assert.ok(legacyVanillaRev);

  const legacyDigest = await computeContentDigest(minimalPng);
  const now = Date.now();
  const migResult = await migrateLegacyVanillaRevisions({
    sqlite,
    contentStore,
    nowMs: now,
    gracePeriodMs: 60_000,
    readLegacyRevision: async () => ({
      revision: legacyVanillaRev.revision,
      assets: [
        {
          descriptor: {
            path: 'assets/tex.png',
            mediaType: 'image/png',
            byteLength: minimalPng.byteLength,
            sha256: legacyDigest.slice('sha256:'.length),
          },
          bytes: minimalPng,
        },
      ],
    }),
  });
  assert.deepEqual(migResult.migrated, ['mod_vanilla']);
  assert.deepEqual(migResult.skippedNonVanilla, ['mod_other']);

  // Original game_asset_refs row remains intact non-destructively
  const legacyRows = sqlite.raw.exec("SELECT COUNT(*) FROM game_asset_refs WHERE module_id = 'mod_vanilla'");
  assert.equal(legacyRows[0]?.values[0]?.[0], 1);

  const manifest = readUniversalAssetManifest(sqlite.raw, 'mod_vanilla');
  assert.ok(manifest);
  assert.equal(manifest.revision, legacyVanillaRev.revision);

  // Conflict check rejects stale expectedRevision
  await assert.rejects(
    () =>
      commitUniversalAssetManifest({
        sqlite,
        contentStore,
        moduleId: 'mod_vanilla',
        expectedRevision: 'stale_rev',
        assets: [{ path: 'assets/tex.png', mimeType: 'image/png', bytes: minimalPng }],
      }),
    LocalLibraryConflictError
  );

  // Orphan blob should be deleted while referenced blob + staging blob are preserved
  const orphan = await contentStore.putBytes(new Uint8Array([42, 43, 44]));
  const stagedOnly = await contentStore.putBytes(new Uint8Array([77, 78, 79]));
  await sqlite.runInTransaction((db) => {
    db.run(
      `INSERT INTO asset_migration_journal (id, module_id, source_revision, target_revision, state, staged_digests_json, grace_until, error_text, created_at, updated_at)
       VALUES ('amj_pending', 'mod_vanilla', ?, 'rev_next', 'staging', ?, ?, NULL, ?, ?)`,
      [
        legacyVanillaRev.revision,
        JSON.stringify([stagedOnly.digest]),
        new Date(now + 60_000).toISOString(),
        new Date(now).toISOString(),
        new Date(now).toISOString(),
      ]
    );
  });

  const referenced = collectReferencedAssetDigests(sqlite.raw, now);
  assert.equal(referenced.has(legacyDigest), true);
  assert.equal(referenced.has(stagedOnly.digest), true);
  assert.equal(referenced.has(orphan.digest), false);

  const gc1 = await runSafeAssetGarbageCollection({ sqlite, contentStore, nowMs: now });
  assert.equal(gc1.deletedObjects, 1);
  assert.equal(gc1.preservedObjects, 2);
  assert.equal(await contentStore.has(orphan.digest), false);
  assert.equal(await contentStore.has(legacyDigest), true);

  // Startup crash recovery marks stale staging rolled_back and finalizes expired verified rows
  const rec = await recoverIncompleteAssetMigrations({
    sqlite,
    contentStore,
    nowMs: now + 120_000,
  });
  assert.equal(rec.rolledBackCount, 1);
  assert.equal(rec.finalizedCount, 1);

  const gc2 = await runSafeAssetGarbageCollection({ sqlite, contentStore, nowMs: now + 120_000 });
  assert.equal(gc2.deletedObjects, 1);
  assert.equal(await contentStore.has(stagedOnly.digest), false);
  assert.equal(await contentStore.has(legacyDigest), true);

  const report = await getStorageQuotaReport(sqlite.raw, contentStore);
  assert.equal(report.manifestCount, 1);
  assert.equal(report.casObjectCount, 1);
  assert.equal(report.pendingMigrations, 0);
});
