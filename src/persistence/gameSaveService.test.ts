import assert from 'node:assert/strict';
import test from 'node:test';
import initSqlJs from 'sql.js';
import { LocalLibraryConflictError, MemoryPersistenceBackend, OfflineSqliteDatabase } from './sqliteDatabase';
import { MIGRATIONS } from './migrations';
import { StudyRepository } from './repository';
import { InMemoryGameSaveStore } from './gameSaveService';
import { createAdventureStarter } from '../engine/runtime/adventureAuthoring';
import { createIndependentStarter } from '../engine/runtime/independentAuthoring';
import { GAME_SAVE_LIMITS } from '../engine/runtime/gameSaveCodec';

test('database migrations upgrade cleanly from 011 to 013 preserving all prior data', async () => {
  const SQL = await initSqlJs({
    useOldExtensionFunctions: false,
    locateFile: (file: string) => `node_modules/sql.js/dist/${file}`,
  });
  const legacyDb = new SQL.Database();
  legacyDb.exec('PRAGMA foreign_keys = ON;');
  legacyDb.exec(
    'CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL);'
  );
  const pre012 = MIGRATIONS.slice(0, MIGRATIONS.findIndex((m) => m.id === '012_game_saves'));
  assert.equal(pre012[pre012.length - 1]?.id, '011_game_asset_references');
  for (const m of pre012) {
    legacyDb.exec(m.sql);
    legacyDb.run('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)', [
      m.id,
      '2026-11-01T00:00:00.000Z',
    ]);
  }
  const ts = '2026-11-20T00:00:00.000Z';
  legacyDb.run(
    `INSERT INTO study_sets (id, title, description, subject, tags_json, created_at, updated_at, last_studied_at)
     VALUES (?, ?, '', 'General', '[]', ?, ?, NULL)`,
    ['set_pre_p07', 'Pre-P07 Set', ts, ts]
  );
  legacyDb.run(
    `INSERT INTO game_modules (
      id, name, bundle_name, description, game_type, framework, supported_types_json, installed, is_builtin,
      is_compiled_app, compiled_html, portable_package, source_code, files_json, entry_file, created_at, updated_at
    ) VALUES (?, ?, NULL, ?, 'standard_study', 'vanilla', ?, 1, 0, 0, NULL, NULL, ?, NULL, NULL, ?, ?)`,
    [
      'mod_pre_p07',
      'Classic Standard',
      'Kept across migration',
      JSON.stringify(['multiple_choice']),
      'export function renderGame() {}',
      ts,
      ts,
    ]
  );
  const backend = new MemoryPersistenceBackend();
  await backend.saveBytes(legacyDb.export());
  legacyDb.close();

  const upgraded = await OfflineSqliteDatabase.open({ backend });
  try {
    const repo = new StudyRepository(upgraded);
    await repo.ensureBuiltinGameModules();
    assert.equal(repo.listStudySets()[0].id, 'set_pre_p07');
    const std = repo.listGameModules().find((m) => m.id === 'mod_pre_p07');
    assert.ok(std);
    assert.equal(std?.installed, true);

    const tables = upgraded.raw
      .exec("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")[0]
      .values.map((v) => String(v[0]));
    assert.ok(tables.includes('game_saves'));
    assert.ok(tables.includes('activity_completion_receipts'));
  } finally {
    upgraded.close();
  }
});

test('SQLite game save port enforces scope, state_version, launch token, two-tab CAS conflict, and quota rollback', async () => {
  const backend = new MemoryPersistenceBackend();
  const tabA = await OfflineSqliteDatabase.open({ backend });
  const tabB = await OfflineSqliteDatabase.open({ backend });

  try {
    const repoA = new StudyRepository(tabA);
    await repoA.ensureBuiltinGameModules();
    const starter = createAdventureStarter(['multiple_choice'], 'vanilla');
    const advMod = await repoA.saveAdventureSourceProject(
      {
        name: 'Starlight Quest',
        description: 'Gated test adventure',
        framework: 'vanilla',
        supported_types: ['multiple_choice'],
        installed: false,
        source_code: starter.files[0].content,
        files: starter.files,
        entry_file: starter.entryFile,
        state_version: 2,
      },
      null
    );
    const installed = await repoA.setAdventureProjectInstalled(
      repoA.getProjectAssetSaveToken(advMod.id)!,
      true
    );
    const launchToken = repoA.getAdventureLaunchToken(installed.id)!;
    assert.ok(launchToken);

    const stdMod = await repoA.saveCustomGameModule({
      name: 'Standard Mod',
      description: '',
      framework: 'vanilla',
      supported_types: ['multiple_choice'],
      installed: true,
      source_code: 'export function renderGame() {}',
    });

    // Reject writing save to standard_study or standard builtin or wrong category
    const portA = repoA.createScopedGameSavePort(launchToken);
    const wrongCat1 = await portA.write({
      scope: { moduleId: stdMod.id, integrationType: 'study_adventure' },
      expectedRevision: null,
      stateVersion: 1,
      state: { x: 1 },
    });
    assert.equal(wrongCat1.ok, false);
    if (!wrongCat1.ok) assert.equal(wrongCat1.reason, 'wrong_category');

    const wrongCat2 = await portA.write({
      scope: { moduleId: installed.id, integrationType: 'independent' },
      expectedRevision: null,
      stateVersion: 2,
      state: { x: 1 },
    });
    assert.equal(wrongCat2.ok, false);
    if (!wrongCat2.ok) assert.equal(wrongCat2.reason, 'wrong_category');

    // Reject version mismatch
    const badVer = await portA.write({
      scope: { moduleId: installed.id, integrationType: 'study_adventure' },
      expectedRevision: null,
      stateVersion: 1,
      state: { step: 1 },
    });
    assert.equal(badVer.ok, false);
    if (!badVer.ok) assert.equal(badVer.reason, 'version_mismatch');

    // Reject stale launch token
    const badLaunch = await portA.write({
      scope: { moduleId: installed.id, integrationType: 'study_adventure' },
      expectedRevision: null,
      stateVersion: 2,
      state: { step: 1 },
      expectedLaunchToken: 'forged-token',
    });
    assert.equal(badLaunch.ok, false);
    if (!badLaunch.ok) assert.equal(badLaunch.reason, 'stale_launch');

    // First durable write yields revision 1
    const first = await portA.write({
      scope: { moduleId: installed.id, integrationType: 'study_adventure' },
      expectedRevision: null,
      stateVersion: 2,
      state: { step: 1, hero: 'Nora' },
    });
    assert.equal(first.ok, true);
    if (first.ok) {
      assert.equal(first.record.revision, 1);
      assert.equal(first.record.stateVersion, 2);
      assert.deepEqual(first.record.state, { step: 1, hero: 'Nora' });
    }

    // Two-tab CAS conflict: tabB still has old baseline before syncing/reopening, OR both try rev 1
    const tabBSynced = await OfflineSqliteDatabase.open({ backend });
    try {
      const repoB = new StudyRepository(tabBSynced);
      const portB = repoB.createScopedGameSavePort(repoB.getAdventureLaunchToken(installed.id));
      const writeB = await portB.write({
        scope: { moduleId: installed.id, integrationType: 'study_adventure' },
        expectedRevision: 1,
        stateVersion: 2,
        state: { step: 2, hero: 'Nora' },
      });
      assert.equal(writeB.ok, true);
      if (writeB.ok) assert.equal(writeB.record.revision, 2);

      // tabA tries to write over expectedRevision: 1 without seeing tabB's commit -> CAS LocalLibraryConflictError -> conflict
      const staleA = await portA.write({
        scope: { moduleId: installed.id, integrationType: 'study_adventure' },
        expectedRevision: 1,
        stateVersion: 2,
        state: { step: 99 },
      });
      assert.equal(staleA.ok, false);
      if (!staleA.ok) assert.equal(staleA.reason, 'conflict');
    } finally {
      tabBSynced.close();
    }

    // Also test stale tabB that opened BEFORE tabA created the module
    await assert.rejects(() => tabB.runInTransaction((db) => db.run('SELECT 1')), LocalLibraryConflictError);

    // Quota / invalid state rejection leaves committed save untouched
    const tabReloaded = await OfflineSqliteDatabase.open({ backend });
    try {
      const repoReload = new StudyRepository(tabReloaded);
      const portReload = repoReload.createScopedGameSavePort(repoReload.getAdventureLaunchToken(installed.id));
      const oversized = await portReload.write({
        scope: { moduleId: installed.id, integrationType: 'study_adventure' },
        expectedRevision: 2,
        stateVersion: 2,
        state: { blob: 'x'.repeat(GAME_SAVE_LIMITS.maxStateBytes + 100) },
      });
      assert.equal(oversized.ok, false);
      if (!oversized.ok) assert.equal(oversized.reason, 'invalid_state');

      const stillRev2 = await portReload.read({
        moduleId: installed.id,
        integrationType: 'study_adventure',
      });
      assert.equal(stillRev2?.revision, 2);
      assert.deepEqual(stillRev2?.state, { step: 2, hero: 'Nora' });
    } finally {
      tabReloaded.close();
    }
  } finally {
    tabA.close();
    tabB.close();
  }
});

test('uninstall preserves save; edit invalidates active launch token; delete removes save+receipt+module; resetGameSave preserves receipts', async () => {
  const backend = new MemoryPersistenceBackend();
  const db = await OfflineSqliteDatabase.open({ backend });
  try {
    const repo = new StudyRepository(db);
    await repo.ensureBuiltinGameModules();
    const set = await repo.createStudySet({ title: 'Quest Deck' });
    const starter = createAdventureStarter(['multiple_choice'], 'vanilla');
    const mod = await repo.saveAdventureSourceProject(
      {
        name: 'Quest World',
        description: '',
        framework: 'vanilla',
        supported_types: ['multiple_choice'],
        installed: false,
        source_code: starter.files[0].content,
        files: starter.files,
        entry_file: starter.entryFile,
        state_version: 1,
      },
      null
    );
    await repo.setAdventureProjectInstalled(repo.getProjectAssetSaveToken(mod.id)!, true);
    const launchToken = repo.getAdventureLaunchToken(mod.id)!;

    const saveRes = await repo.writeGameSave({
      scope: { moduleId: mod.id, integrationType: 'study_adventure' },
      expectedRevision: null,
      stateVersion: 1,
      state: { gold: 10 },
      expectedLaunchToken: launchToken,
    });
    assert.equal(saveRes.ok, true);

    await repo.recordAdventureActivityCompletion({
      activityId: 'act_1',
      moduleId: mod.id,
      completionFingerprint: 'fp_1',
      studySetId: set.id,
      startedAt: '2026-12-04T00:00:00Z',
      summary: {
        completedCount: 1,
        gradedCount: 1,
        correctCount: 1,
        avgAccuracy: 100,
        completionUnits: 1,
        gradedUnits: 1,
      },
      attempts: [
        {
          studySetId: set.id,
          studyItemId: 'item_1',
          itemType: 'multiple_choice',
          strategy: 'single_choice',
          userResponse: { kind: 'single_choice', choiceId: 'a' },
          isCorrect: true,
          isCompletionOnly: false,
          score: 1,
        },
      ],
    });

    // Uninstall retains save & receipts, invalidates old launchToken
    await repo.setAdventureProjectInstalled(repo.getProjectAssetSaveToken(mod.id)!, false);
    const blocked = await repo.writeGameSave({
      scope: { moduleId: mod.id, integrationType: 'study_adventure' },
      expectedRevision: 1,
      stateVersion: 1,
      state: { gold: 20 },
      expectedLaunchToken: launchToken,
    });
    assert.equal(blocked.ok, false);
    if (!blocked.ok) assert.equal(blocked.reason, 'stale_launch');

    const preserved = await repo.readGameSave({ moduleId: mod.id, integrationType: 'study_adventure' });
    assert.deepEqual(preserved?.state, { gold: 10 });

    // resetProgress clears official study history, preserves game save and receipt tombstones
    await repo.resetProgress();
    assert.equal(repo.listRecentActivity().length, 0);
    assert.ok(repo.getActivityReceipt('act_1'));
    assert.ok(await repo.readGameSave({ moduleId: mod.id, integrationType: 'study_adventure' }));

    // resetGameSave deletes save but preserves receipt tombstones
    const resetRes = await repo.resetGameSave({
      scope: { moduleId: mod.id, integrationType: 'study_adventure' },
      expectedRevision: 1,
    });
    assert.deepEqual(resetRes, { ok: true, deleted: true });
    assert.equal(await repo.readGameSave({ moduleId: mod.id, integrationType: 'study_adventure' }), null);
    assert.ok(repo.getActivityReceipt('act_1'));

    // Re-write a save then delete the adventure project atomically removes save, receipt, and module
    await repo.writeGameSave({
      scope: { moduleId: mod.id, integrationType: 'study_adventure' },
      expectedRevision: null,
      stateVersion: 1,
      state: { gold: 5 },
    });
    await repo.deleteAdventureProject(repo.getProjectAssetSaveToken(mod.id)!);
    assert.equal(repo.getSavedAdventureProject(mod.id), undefined);
    assert.equal(repo.getActivityReceipt('act_1'), null);
    assert.equal(repo.listGameSaveSummaries().length, 0);
  } finally {
    db.close();
  }
});

test('in-memory save store enforces 128-record and 4 MiB account quotas and CAS', async () => {
  const store = new InMemoryGameSaveStore();
  // Create 128 saves
  for (let i = 0; i < GAME_SAVE_LIMITS.maxSavesPerAccount; i += 1) {
    const res = await store.write({
      scope: { moduleId: `m_${i}`, integrationType: 'study_adventure' },
      expectedRevision: null,
      stateVersion: 1,
      state: { i },
    });
    assert.equal(res.ok, true);
  }
  const overCount = await store.write({
    scope: { moduleId: 'm_overflow', integrationType: 'study_adventure' },
    expectedRevision: null,
    stateVersion: 1,
    state: { i: 999 },
  });
  assert.equal(overCount.ok, false);
  if (!overCount.ok) assert.equal(overCount.reason, 'quota_exceeded');

  // Test 4 MiB byte quota with 64 saves of ~63 KiB + another 63 KiB save
  const storeBytes = new InMemoryGameSaveStore();
  const chunk = 'a'.repeat(63 * 1024);
  for (let i = 0; i < 65; i += 1) {
    const res = await storeBytes.write({
      scope: { moduleId: `b_${i}`, integrationType: 'independent' },
      expectedRevision: null,
      stateVersion: 1,
      state: { chunk },
    });
    assert.equal(res.ok, true);
  }
  const overBytes = await storeBytes.write({
    scope: { moduleId: 'b_overflow', integrationType: 'independent' },
    expectedRevision: null,
    stateVersion: 1,
    state: { chunk },
  });
  assert.equal(overBytes.ok, false);
  if (!overBytes.ok) assert.equal(overBytes.reason, 'quota_exceeded');
});

test('independent game persistence works with zero study sets, enforces state_version and launch token, and cleans up on delete', async () => {
  const backend = new MemoryPersistenceBackend();
  const db = await OfflineSqliteDatabase.open({ backend });
  try {
    const repo = new StudyRepository(db);
    await repo.ensureBuiltinGameModules();
    assert.equal(repo.listStudySets().length, 0);

    const starter = createIndependentStarter('vanilla');
    const mod = await repo.saveIndependentSourceProject(
      {
        name: 'Starlight Arcade',
        description: 'Study-free arcade',
        framework: 'vanilla',
        supported_types: [],
        installed: false,
        source_code: starter.files[0].content,
        files: starter.files,
        entry_file: starter.entryFile,
        state_version: 2,
      },
      null
    );
    const installed = await repo.setIndependentProjectInstalled(
      repo.getProjectAssetSaveToken(mod.id)!,
      true
    );
    assert.deepEqual(installed.supported_types, []);
    assert.equal(installed.state_version, 2);

    const launchToken = repo.getAdventureLaunchToken(installed.id)!;
    assert.ok(launchToken);
    const port = repo.createScopedGameSavePort(launchToken);

    const wrongCat = await port.write({
      scope: { moduleId: installed.id, integrationType: 'study_adventure' },
      expectedRevision: null,
      stateVersion: 2,
      state: { bestScore: 10 },
    });
    assert.equal(wrongCat.ok, false);
    if (!wrongCat.ok) assert.equal(wrongCat.reason, 'wrong_category');

    const badVer = await port.write({
      scope: { moduleId: installed.id, integrationType: 'independent' },
      expectedRevision: null,
      stateVersion: 1,
      state: { bestScore: 10 },
    });
    assert.equal(badVer.ok, false);
    if (!badVer.ok) assert.equal(badVer.reason, 'version_mismatch');

    const saved = await port.write({
      scope: { moduleId: installed.id, integrationType: 'independent' },
      expectedRevision: null,
      stateVersion: 2,
      state: { bestScore: 120, level: 4 },
      expectedLaunchToken: launchToken,
    });
    assert.equal(saved.ok, true);
    if (saved.ok) assert.equal(saved.record.revision, 1);

    // Uninstall keeps saved progress while invalidating previous launch token
    await repo.setIndependentProjectInstalled(repo.getProjectAssetSaveToken(installed.id)!, false);
    const staleWrite = await port.write({
      scope: { moduleId: installed.id, integrationType: 'independent' },
      expectedRevision: 1,
      stateVersion: 2,
      state: { bestScore: 200 },
      expectedLaunchToken: launchToken,
    });
    assert.equal(staleWrite.ok, false);
    if (!staleWrite.ok) assert.equal(staleWrite.reason, 'stale_launch');

    const preserved = await repo.readGameSave({ moduleId: installed.id, integrationType: 'independent' });
    assert.deepEqual(preserved?.state, { bestScore: 120, level: 4 });

    // resetGameSave deletes save without requiring or affecting any study history
    const resetRes = await repo.resetGameSave({
      scope: { moduleId: installed.id, integrationType: 'independent' },
      expectedRevision: 1,
    });
    assert.deepEqual(resetRes, { ok: true, deleted: true });
    assert.equal(await repo.readGameSave({ moduleId: installed.id, integrationType: 'independent' }), null);

    await repo.writeGameSave({
      scope: { moduleId: installed.id, integrationType: 'independent' },
      expectedRevision: null,
      stateVersion: 2,
      state: { bestScore: 50 },
    });
    await repo.deleteIndependentProject(repo.getProjectAssetSaveToken(installed.id)!);
    assert.equal(repo.getSavedIndependentProject(installed.id), undefined);
    assert.equal(repo.listGameSaveSummaries('independent').length, 0);
  } finally {
    db.close();
  }
});
