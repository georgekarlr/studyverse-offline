import test from 'node:test';
import assert from 'node:assert/strict';
import { createIndependentStarter } from './independentAuthoring';
import { buildIndependentSandboxDocument } from './independentSandboxDocument';
import {
  INDEPENDENT_MANIFEST_TAG,
  INDEPENDENT_CONFIG_TAG,
  INDEPENDENT_TOKEN_SLOT,
  type IndependentRunnableManifest,
} from './independentRunnableContract';
import { parseIndependentRunnableApp, assertIndependentRunnableRecord } from './independentRunnableImport';
import { MemoryPersistenceBackend, OfflineSqliteDatabase } from '../../persistence/sqliteDatabase';
import { StudyRepository } from '../../persistence/repository';
import {
  exportLibraryBackupJson,
  prepareLibraryBackup,
  restoreReviewedLibraryBackup,
} from '../../services/libraryBackupService';

const metadata: IndependentRunnableManifest = {
  format: 'studyverse-independent-runnable-app',
  version: 1,
  game_type: 'independent',
  name: 'Sample Independent Arcade',
  bundle_name: null,
  description: 'Study-free game.',
  framework: 'vanilla',
  supported_types: [],
  state_version: 2,
  built_at: '2026-12-07T00:00:00Z',
};

function fixture() {
  const starter = createIndependentStarter('vanilla');
  const guestDocument = buildIndependentSandboxDocument(
    {
      framework: 'vanilla',
      files: starter.files,
      entryFile: starter.entryFile,
      sourceCode: starter.files.find((f) => f.path === starter.entryFile)!.content,
    },
    INDEPENDENT_TOKEN_SLOT
  );
  const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
  const raw =
    INDEPENDENT_MANIFEST_TAG +
    json(metadata) +
    '</script>' +
    INDEPENDENT_CONFIG_TAG +
    json({ manifest: metadata, guestDocument }) +
    '</script><script>throw Error("untrusted outer host")</script>';
  return { raw, guestDocument };
}

test('Independent runnable import extracts only isolated guest and validates exact metadata', () => {
  const { raw, guestDocument } = fixture();
  assert.deepEqual(parseIndependentRunnableApp(raw), { manifest: metadata, guestDocument });
  for (const changed of [
    raw + INDEPENDENT_MANIFEST_TAG,
    raw.replace(INDEPENDENT_TOKEN_SLOT, 'bad-slot'),
    raw.replace('"state_version":2', '"state_version":3'),
    raw.replace('"supported_types":[]', '"supported_types":["multiple_choice"]'),
  ]) {
    assert.throws(() => parseIndependentRunnableApp(changed));
  }
});

test('compiled Independent install and v3 backup restore work with zero study sets and reset install flag', async () => {
  const db = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  const other = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  try {
    const repo = new StudyRepository(db);
    const target = new StudyRepository(other);
    await repo.ensureBuiltinGameModules();
    await target.ensureBuiltinGameModules();

    const saved = await repo.saveIndependentRunnableProject(fixture().raw);
    assert.equal(saved.installed, false);
    assert.equal(saved.state_version, 2);
    assert.deepEqual(saved.supported_types, []);

    const installed = await repo.setIndependentProjectInstalled(repo.getProjectAssetSaveToken(saved.id)!, true);
    assertIndependentRunnableRecord(installed);

    const scope = { moduleId: saved.id, integrationType: 'independent' as const };
    const written = await repo
      .createScopedGameSavePort(repo.getAdventureLaunchToken(saved.id))
      .write({ scope, expectedRevision: null, stateVersion: 2, state: { score: 90 } });
    assert.equal(written.ok, true);

    const raw = await exportLibraryBackupJson(repo);
    const prepared = await prepareLibraryBackup(raw);
    assert.equal(prepared.review.version, 3);

    await restoreReviewedLibraryBackup(target, prepared);
    const restored = target.getSavedIndependentProject(saved.id)!;
    assert.equal(restored.installed, false);
    assertIndependentRunnableRecord(restored);
    assert.deepEqual((await target.readGameSave(scope))?.state, { score: 90 });
  } finally {
    db.close();
    other.close();
  }
});
