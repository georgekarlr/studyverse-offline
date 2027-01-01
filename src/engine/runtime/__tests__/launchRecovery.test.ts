import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MemoryPersistenceBackend, OfflineSqliteDatabase } from '../../../persistence/sqliteDatabase';
import { getRecoveryCheckpoint } from '../../../persistence/recoveryStore';
import { StudyRepository, sameProjectSaveToken } from '../../../persistence/repository';
import {
  capturePinnedModuleRevision, isPinnedSessionModuleStillCompatible, isValidAdventureRunState,
  isValidIndependentRunState, saveAdventureRunCheckpoint, saveIndependentRunCheckpoint,
} from '../../../services/studyRecovery';
import { sameLaunchModule, snapshotLaunchModule } from '../runnableLaunch';

const insertModule = `INSERT INTO game_modules
  (id, name, game_type, supported_types_json, created_at, updated_at, is_compiled_app, compiled_html)
  VALUES (?, 'Test', ?, '["flashcard"]', 'created', 'same timestamp', 1, ?)`;

for (const mode of ['study_adventure', 'independent'] as const) {
  test(`${mode} run recovery stays small when the compiled document exceeds 10 MiB`, async t => {
    const sqlite = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
    t.after(() => sqlite.close());
    const repo = new StudyRepository(sqlite);
    const moduleId = mode;
    sqlite.raw.run(insertModule, [moduleId, mode, '<html>' + 'a'.repeat(10 * 1024 * 1024) + '</html>']);
    const pinnedLaunchToken = repo.getAdventureLaunchToken(moduleId);
    assert.ok(pinnedLaunchToken && pinnedLaunchToken.length < 128);
    const base = { moduleId, runId: mode, moduleName: 'Test', startedAt: new Date().toISOString(), pinnedLaunchToken };
    const config = { moduleId, resumeFromSave: false, resetExistingSave: false };
    const owner = 'test-owner';
    const saved = mode === 'study_adventure'
      ? await saveAdventureRunCheckpoint(owner, { ...base, config: { ...config, selectedSetIds: [], checkMode: 'after_answering' } })
      : await saveIndependentRunCheckpoint(owner, { ...base, config: { ...config, integrationType: 'independent', allowSave: true } });
    assert.ok(JSON.stringify(saved).length < 1024);
    const loaded = await getRecoveryCheckpoint(owner, saved.activityType, base.runId);
    assert.deepEqual(loaded?.state, saved.state);
    assert.ok(mode === 'study_adventure' ? isValidAdventureRunState(loaded.state) : isValidIndependentRunState(loaded.state));
  });
}

test('Launch revisions persist, ignore display edits, and fence replacements, assets, saves and resets', async t => {
  const backend = new MemoryPersistenceBackend();
  const first = await OfflineSqliteDatabase.open({ backend });
  const id = 'local';
  await first.runInTransaction(db => { db.run(insertModule, [id, 'independent', 'game A']); });
  const original = new StudyRepository(first).getAdventureLaunchToken(id)!;
  first.close();
  const sqlite = await OfflineSqliteDatabase.open({ backend });
  t.after(() => sqlite.close());
  const repo = new StudyRepository(sqlite);
  const token = () => repo.getAdventureLaunchToken(id);
  assert.equal(token(), original);
  sqlite.raw.run("UPDATE game_modules SET description = 'edited' WHERE id = ?", [id]);
  assert.equal(token(), original);
  sqlite.raw.run("UPDATE game_modules SET compiled_html = 'game B' WHERE id = ?", [id]);
  const replaced = token();
  assert.ok(replaced && replaced !== original);
  sqlite.raw.run(`INSERT INTO project_asset_manifests (module_id, revision, manifest_json, updated_at)
    VALUES (?, 'assets-1', '{}', 'now')`, [id]);
  const withAssets = token();
  assert.notEqual(withAssets, replaced);
  sqlite.raw.run("UPDATE project_asset_manifests SET revision='assets-2' WHERE module_id=?", [id]);
  assert.notEqual(token(), withAssets);
  const scope = { moduleId: id, integrationType: 'independent' as const };
  const stale = { scope, expectedLaunchToken: original, expectedRevision: null };
  const write = await repo.writeGameSave({ ...stale, stateVersion: 1, state: { score: 1 } });
  const reset = await repo.resetGameSave(stale);
  assert.ok(!write.ok && write.reason === 'stale_launch');
  assert.ok(!reset.ok && reset.reason === 'stale_launch');
  const before = token();
  sqlite.raw.run('UPDATE game_modules SET installed=0 WHERE id=?', [id]);
  assert.notEqual(token(), before);
  sqlite.raw.run('DELETE FROM game_modules WHERE id=?', [id]);
  assert.equal(token(), null);
  sqlite.raw.run(insertModule, [id, 'independent', 'game A']);
  assert.notEqual(token(), original);
});

test('Session pins read revision metadata only and reject edits with unchanged timestamps', async t => {
  const sqlite = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  t.after(() => sqlite.close());
  const repo = new StudyRepository(sqlite);
  const id = 'round';
  sqlite.raw.run(insertModule, [id, 'study_session', 'large'.repeat(100000)]);
  const saved = repo.getSavedSessionProject(id)!;
  const selected = snapshotLaunchModule(saved);
  const stringify = t.mock.method(JSON, 'stringify');
  const parse = t.mock.method(JSON, 'parse');
  const token = repo.getProjectAssetSaveToken(id);
  assert.ok(token && token.sourceSignature.length < 128);
  const pinned = capturePinnedModuleRevision(repo, saved);
  assert.ok(isPinnedSessionModuleStillCompatible(repo, pinned));
  assert.ok(sameLaunchModule(saved, selected));
  assert.ok(!sameLaunchModule({ ...saved, compiled_html: 'different' }, selected));
  assert.ok(!stringify.mock.calls.some(c => c.result?.includes('largelarge')));
  assert.equal(parse.mock.calls.length, 0);
  sqlite.raw.run("UPDATE game_modules SET compiled_html = 'new' WHERE id = ?", [id]);
  assert.ok(!sameProjectSaveToken(repo.getProjectAssetSaveToken(id), token));
  assert.ok(!isPinnedSessionModuleStillCompatible(repo, pinned));
});
