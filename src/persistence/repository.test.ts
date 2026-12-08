import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import initSqlJs from 'sql.js';
import { CANONICAL_SEED_FIXTURE } from '../data/seedStudySet';
import { DEFAULT_IDE_MODULE_TEMPLATE } from '../engine/gameRegistry';
import { MIGRATIONS } from './migrations';
import { OfflineSqliteDatabase, MemoryPersistenceBackend } from './sqliteDatabase';
import { StudyRepository } from './repository';
import { LocalLibraryConflictError } from './sqliteDatabase';
import { createSessionStarter } from '../engine/runtime/sessionAuthoring';
import { createAdventureStarter } from '../engine/runtime/adventureAuthoring';
import { createIndependentStarter } from '../engine/runtime/independentAuthoring';
import {
  exportStudySetToBundle,
  importStudySetTransactional,
  restoreLibraryFromBackupJson,
} from '../services/studyService';
import { LIBRARY_BACKUP_LIMITS } from '../services/libraryBackupService';

test('SQLite repository boots with zero mock study sets, registers built-in game modules, and tracks custom sets/progress', async () => {
  const sqlite = await OfflineSqliteDatabase.open({
    backend: new MemoryPersistenceBackend(),
  });
  const repo = new StudyRepository(sqlite);

  await repo.ensureBuiltinGameModules();

  // Zero mock study sets on fresh startup
  assert.equal(repo.listStudySets().length, 0);

  // Only Study Standard is registered by default (zero built-in mini-games)
  const modules = repo.listGameModules();
  assert.equal(modules.length, 1);
  assert.equal(modules[0].id, 'standard');
  assert.equal(modules[0].installed, true);

  // Study Standard stays permanently installed
  await repo.setGameModuleInstalled('standard', false);
  assert.equal(repo.listGameModules().find((m) => m.id === 'standard')?.installed, true);

  // Create a real user study set from fixture items
  const created = await repo.createStudySet({
    title: 'User Physics Set',
    description: 'User authored items',
    subject: 'Physics',
    tags: ['physics'],
    items: CANONICAL_SEED_FIXTURE.items,
  });
  assert.equal(repo.listStudySetsWithCounts()[0].itemCount, 7);

  // Save with revision history
  const editedItems = created.items.map((it) => ({ id: it.id, data: it.data }));
  if (editedItems[0].data.item_type === 'flashcard') {
    editedItems[0] = {
      id: editedItems[0].id,
      data: {
        ...editedItems[0].data,
        content: {
          ...editedItems[0].data.content,
          hint: 'Capital begins with T.',
        },
      },
    };
  }
  await repo.saveStudySetAndItems({
    id: created.id,
    title: created.title,
    description: created.description,
    subject: created.subject,
    tags: created.tags,
    items: editedItems,
  });

  const revisions = repo.listItemRevisions(created.items[0].id);
  assert.equal(revisions.length, 1);

  // Record a study session and verify progress
  await repo.recordStudySession({
    studySetId: created.id,
    mode: 'standard_practice',
    startedAt: new Date().toISOString(),
    attempts: [
      {
        studySetId: created.id,
        studyItemId: created.items[1].id,
        itemType: 'multiple_choice',
        strategy: 'single_choice',
        userResponse: { kind: 'single_choice', choiceId: 'b' },
        isCorrect: true,
        isCompletionOnly: false,
        score: 1,
      },
    ],
  });

  const summary = repo.getSetProgressSummaries().get(created.id)!;
  assert.equal(summary.attempted_items, 1);
  assert.equal(summary.average_accuracy, 1);

  // Reset progress must keep Study Sets intact
  await repo.resetProgress();
  const afterResetSummary = repo.getSetProgressSummaries().get(created.id)!;
  assert.equal(afterResetSummary.attempted_items, 0);
  assert.equal(repo.listStudySets().length, 1);

  sqlite.close();
});

test('custom IDE module CRUD, import/export, and full backup/restore preserve library integrity', async () => {
  const sqlite = await OfflineSqliteDatabase.open({
    backend: new MemoryPersistenceBackend(),
  });
  const repo = new StudyRepository(sqlite);
  await repo.ensureBuiltinGameModules();

  const created = await repo.createStudySet({
    title: 'Sample Test Set',
    description: '',
    subject: 'General',
    tags: [],
    items: CANONICAL_SEED_FIXTURE.items,
  });

  // Save a multi-file custom IDE module using React 19 framework (enforces 1 study type per game)
  const customFiles = [
    {
      path: 'src/Game.jsx',
      content: `import { labelPrefix } from './utils.js';\nexport default function Game({ item, submit }) { return <div>{labelPrefix}</div>; }`,
    },
    {
      path: 'src/utils.js',
      content: `export const labelPrefix = 'Galaxy';`,
    },
    {
      path: 'src/styles.css',
      content: `.sv-btn { color: #fff; }`,
    },
  ];
  const customMod = await repo.saveCustomGameModule({
    name: 'Galaxy Shooter',
    bundle_name: 'IDE Creations',
    description: 'Shoot target planets',
    framework: 'react',
    supported_types: ['multiple_choice'],
    installed: true,
    source_code: customFiles[0].content,
    files: customFiles,
    entry_file: 'src/Game.jsx',
  });
  assert.equal(repo.listGameModules().length, 2);
  assert.equal(customMod.is_builtin, false);
  assert.equal(customMod.framework, 'react');
  assert.deepEqual(customMod.supported_types, ['multiple_choice']);
  assert.equal(customMod.files?.length, 3);
  assert.equal(customMod.entry_file, 'src/Game.jsx');
  assert.ok(customMod.files?.some((f) => f.path === 'src/utils.js'));

  await repo.setGameModuleInstalled(customMod.id, false);
  assert.equal(repo.listGameModules().find((m) => m.id === customMod.id)?.installed, false);
  await repo.setGameModuleInstalled(customMod.id, true);

  const exported = exportStudySetToBundle(created);
  assert.equal(exported.items.length, 7);
  assert.deepEqual(exported.items[0], CANONICAL_SEED_FIXTURE.items[0]);

  // Invalid import must fail without modifying database
  const failedImport = await importStudySetTransactional(repo, '{"items":[{"item_type":"bad"}]}');
  assert.equal(failedImport.ok, false);
  assert.equal(repo.listStudySets().length, 1);

  // Valid re-import as new copy succeeds
  const okImport = await importStudySetTransactional(repo, JSON.stringify(exported), {
    duplicatePolicy: 'keep_both',
  });
  assert.equal(okImport.ok, true);
  assert.equal(repo.listStudySets().length, 2);

  // Full backup & restore roundtrip preserves study sets AND custom IDE multi-file modules + framework
  const backupObj = repo.exportFullBackup();
  const backupJson = JSON.stringify(backupObj);
  await repo.deleteStudySet(okImport.importedSet!.id);
  await repo.deleteCustomGameModule(customMod.id);
  assert.equal(repo.listStudySets().length, 1);
  assert.equal(repo.listGameModules().length, 1);

  // Corrupt restore must not destroy existing data
  const badRestore = await restoreLibraryFromBackupJson(repo, '{"backup_version":99}');
  assert.equal(badRestore.ok, false);
  assert.equal(repo.listStudySets().length, 1);

  // Valid restore recovers all 2 sets and custom multi-file module
  const goodRestore = await restoreLibraryFromBackupJson(repo, backupJson);
  assert.equal(goodRestore.ok, true);
  assert.equal(repo.listStudySets().length, 2);
  assert.equal(repo.listGameModules().length, 2);
  const restoredMod = repo.listGameModules().find((m) => m.id === customMod.id)!;
  assert.equal(restoredMod.framework, 'react');
  assert.equal(restoredMod.files?.length, 3);
  assert.equal(restoredMod.entry_file, 'src/Game.jsx');

  // Legacy backup missing framework and files fields restores cleanly as 'vanilla' + 1 synthesized file
  const legacyBackup = {
    ...backupObj,
    game_modules: (backupObj.game_modules ?? []).map(
      ({ framework: _fw, files: _files, entry_file: _entry, ...rest }) => rest
    ),
  };
  const legacyRestore = await restoreLibraryFromBackupJson(repo, JSON.stringify(legacyBackup));
  assert.equal(legacyRestore.ok, true);
  const legacyRestoredMod = repo.listGameModules().find((m) => m.id === customMod.id)!;
  assert.equal(legacyRestoredMod.framework, 'vanilla');
  assert.equal(legacyRestoredMod.files?.length, 1);

  // Compiled runnable app installs without editable source files and survives backup/restore
  const compiledApp = await repo.installCompiledRunnableApp({
    name: 'Compiled Quiz Runner',
    bundle_name: 'Release Build',
    description: 'Compiled standalone game app',
    framework: 'vanilla',
    supported_types: ['multiple_choice'],
    compiled_html: '<!doctype html><html><body>Compiled</body></html>',
    installed: true,
  });
  assert.equal(compiledApp.is_compiled_app, true);
  assert.equal(compiledApp.installed, true);
  assert.equal(compiledApp.files, undefined);
  assert.equal(compiledApp.source_code, '');
  assert.ok(compiledApp.compiled_html?.includes('Compiled'));

  const withCompiledBackup = JSON.stringify(repo.exportFullBackup());
  await repo.deleteCustomGameModule(compiledApp.id);
  const restoredWithCompiled = await restoreLibraryFromBackupJson(repo, withCompiledBackup);
  assert.equal(restoredWithCompiled.ok, true);
  const reloadedCompiled = repo.listGameModules().find((m) => m.id === compiledApp.id)!;
  assert.equal(reloadedCompiled.is_compiled_app, true);
  assert.equal(reloadedCompiled.files, undefined);
  assert.equal(reloadedCompiled.source_code, '');
  assert.ok(reloadedCompiled.compiled_html?.includes('Compiled'));

  sqlite.close();
});


test('retired saved items remain in full backups but not in active study sets or editor saves', async () => {
  const sqlite=await OfflineSqliteDatabase.open({backend:new MemoryPersistenceBackend()});const repo=new StudyRepository(sqlite);
  await repo.ensureBuiltinGameModules();
  const set=await repo.createStudySet({title:'Archive preservation',items:[CANONICAL_SEED_FIXTURE.items[0]]});
  const backup=repo.exportFullBackup(),now=new Date().toISOString();
  const retired={id:'retired-item',study_set_id:set.id,position:1,item_type:'math_numeric' as const,data:{item_type:'math_numeric' as const,content:{prompt:'Old numeric'},answer_key:{grading_policy:'auto' as const,evaluator:{strategy:'numeric' as const,expected:2,tolerance:0}}},created_at:now,updated_at:now};
  backup.study_items.push(retired);
  const restore=await restoreLibraryFromBackupJson(repo,JSON.stringify(backup));assert.equal(restore.ok,true);
  assert.equal(repo.getStudySetWithItems(set.id)?.items.length,1);assert.equal(repo.listStudySetsWithCounts()[0].itemCount,1);
  await repo.saveStudySetAndItems({id:set.id,title:set.title,description:set.description,subject:set.subject,tags:set.tags,items:set.items.map(i=>({id:i.id,data:i.data}))});
  assert.ok(repo.exportFullBackup().study_items.some(i=>i.id===retired.id));
  sqlite.close();
});

test('migration 009->010 preserves existing modules and defaults game_type to standard_study', async () => {
  const SQL = await initSqlJs({
    useOldExtensionFunctions: false,
    locateFile: (file: string) => `node_modules/sql.js/dist/${file}`,
  });
  const legacyDb = new SQL.Database();
  legacyDb.exec('PRAGMA foreign_keys = ON;');
  legacyDb.exec(
    'CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL);'
  );
  const pre010 = MIGRATIONS.slice(0, MIGRATIONS.findIndex((m) => m.id === '010_game_integration_type'));
  assert.equal(pre010[pre010.length - 1]?.id, '009_portable_game_packages');
  for (const m of pre010) {
    legacyDb.exec(m.sql);
    legacyDb.run('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)', [
      m.id,
      '2026-11-01T00:00:00.000Z',
    ]);
  }

  const ts = '2026-11-15T12:34:56.000Z';
  legacyDb.run(
    `INSERT INTO game_modules (
      id, name, bundle_name, description, framework, supported_types_json, installed, is_builtin,
      is_compiled_app, compiled_html, portable_package, source_code, files_json, entry_file, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      'standard',
      'Study Standard',
      null,
      'Built-in',
      'vanilla',
      JSON.stringify(['multiple_choice']),
      1,
      1,
      0,
      null,
      null,
      '',
      null,
      null,
      ts,
      ts,
    ]
  );
  legacyDb.run(
    `INSERT INTO game_modules (
      id, name, bundle_name, description, framework, supported_types_json, installed, is_builtin,
      is_compiled_app, compiled_html, portable_package, source_code, files_json, entry_file, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      'legacy_custom',
      'Legacy Arena',
      'Archive Pack',
      'Pre-010 custom game',
      'canvas2d',
      JSON.stringify(['multiple_choice']),
      1,
      0,
      0,
      null,
      null,
      'export function renderGame() {}',
      JSON.stringify([{ path: 'src/main.js', content: 'export function renderGame() {}' }]),
      'src/main.js',
      ts,
      ts,
    ]
  );

  const backend = new MemoryPersistenceBackend();
  await backend.saveBytes(legacyDb.export());
  legacyDb.close();

  const upgraded = await OfflineSqliteDatabase.open({ backend });
  const repo = new StudyRepository(upgraded);
  await repo.ensureBuiltinGameModules();

  const modules = repo.listGameModules();
  assert.equal(modules.length, 2);
  const standard = modules.find((m) => m.id === 'standard')!;
  const custom = modules.find((m) => m.id === 'legacy_custom')!;
  assert.equal(standard.game_type, 'standard_study');
  assert.equal(standard.created_at, ts);
  assert.equal(custom.game_type, 'standard_study');
  assert.equal(custom.framework, 'canvas2d');
  assert.equal(custom.created_at, ts);
  assert.equal(custom.updated_at, ts);
  assert.equal(custom.files?.[0]?.content, 'export function renderGame() {}');

  upgraded.close();
});

test('game_type validation rejects unknown/unsupported backups, protects cross-type overwrites, and classifies portable imports as standard_study', async () => {
  const sqlite = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  const repo = new StudyRepository(sqlite);
  await repo.ensureBuiltinGameModules();

  const set = await repo.createStudySet({
    title: 'Protected Set',
    items: [CANONICAL_SEED_FIXTURE.items[0]],
  });
  const savedCustom = await repo.saveCustomGameModule({
    name: 'My Standard Game',
    description: 'Standard item game',
    framework: 'vanilla',
    supported_types: ['multiple_choice'],
    installed: true,
    source_code: 'export function renderGame() {}',
  });
  assert.equal(savedCustom.game_type, 'standard_study');

  // Export explicitly includes game_type and preserves legacy missing-field restore compatibility
  const exportedBackup = repo.exportFullBackup();
  assert.ok(exportedBackup.game_modules?.every((m) => m.game_type === 'standard_study'));

  const legacyMissingTypeBackup = {
    ...exportedBackup,
    game_modules: (exportedBackup.game_modules ?? []).map(({ game_type: _gt, ...rest }) => rest),
  };
  const legacyRes = await restoreLibraryFromBackupJson(
    repo,
    JSON.stringify(legacyMissingTypeBackup)
  );
  assert.equal(legacyRes.ok, true);
  assert.equal(repo.listGameModules().find((m) => m.id === savedCustom.id)?.game_type, 'standard_study');

  // Explicit unknown game_type in backup fails before destructive restore
  const unknownTypeBackup = {
    ...exportedBackup,
    study_sets: [],
    study_items: [],
    game_modules: [
      ...(exportedBackup.game_modules ?? []),
      { ...savedCustom, id: 'bad_mod', game_type: 'unknown_future_mode' },
    ],
  };
  const unknownRes = await restoreLibraryFromBackupJson(repo, JSON.stringify(unknownTypeBackup));
  assert.equal(unknownRes.ok, false);
  assert.equal(repo.listStudySets().length, 1);
  assert.equal(repo.listStudySets()[0].id, set.id);

  // Legacy v1 cannot represent Adventure or Independent modules, regardless of readiness.
  for (const futureType of ['study_adventure', 'independent'] as const) {
    const unsupportedBackup = {
      ...exportedBackup,
      study_sets: [],
      study_items: [],
      game_modules: [
        ...(exportedBackup.game_modules ?? []),
        {
          ...savedCustom,
          id: `future_${futureType}`,
          game_type: futureType,
          supported_types: futureType === 'independent' ? [] : savedCustom.supported_types,
        },
      ],
    };
    const res = await restoreLibraryFromBackupJson(repo, JSON.stringify(unsupportedBackup));
    assert.equal(res.ok, false);
    assert.match(res.error ?? '', /Unsupported game integration type|Version 1 cannot represent save-bearing game modules/i);
    assert.equal(repo.listStudySets().length, 1);
  }

  // Invalid built-in identity in backup fails before destructive restore
  const badBuiltinBackup = {
    ...exportedBackup,
    study_sets: [],
    study_items: [],
    game_modules: [
      ...(exportedBackup.game_modules ?? []),
      { ...savedCustom, id: 'fake_builtin', is_builtin: true },
    ],
  };
  const badBuiltinRes = await restoreLibraryFromBackupJson(repo, JSON.stringify(badBuiltinBackup));
  assert.equal(badBuiltinRes.ok, false);
  assert.equal(repo.listStudySets().length, 1);

  // Valid independent project is excluded from standard_study queries and rejects cross-type overwrite
  const validIndependent = await repo.saveIndependentSourceProject(
    {
      name: 'Valid Independent Mod',
      description: 'Standalone study-free game',
      framework: 'vanilla',
      supported_types: [],
      installed: false,
      state_version: 1,
      source_code: 'export function renderIndependent(ctx) { ctx.root.textContent = "ok"; }',
      files: [{ path: 'src/main.js', content: 'export function renderIndependent(ctx) { ctx.root.textContent = "ok"; }' }],
      entry_file: 'src/main.js',
    },
    null
  );
  await repo.setIndependentProjectInstalled(repo.getProjectAssetSaveToken(validIndependent.id)!, true);
  assert.equal(repo.listIndependentProjects().some((m) => m.id === validIndependent.id), true);
  assert.equal(repo.listGameModules({ integrationType: 'standard_study' }).some((m) => m.id === validIndependent.id), false);
  assert.equal(repo.listInstalledGameModules().some((m) => m.id === validIndependent.id), false);

  await assert.rejects(
    () =>
      repo.saveCustomGameModule({
        id: validIndependent.id,
        name: 'Hijack Attempt',
        description: 'Should fail',
        framework: 'vanilla',
        supported_types: ['multiple_choice'],
        installed: true,
        source_code: 'export function renderGame() {}',
      }),
    /different game integration type/i
  );

  // Invalid independent row with non-empty study types fails cleanly in catalog diagnostics without breaking other rows
  const now = new Date().toISOString();
  sqlite.raw.run(
    `INSERT INTO game_modules (
      id, name, bundle_name, description, game_type, framework, supported_types_json, installed, is_builtin, source_code, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      'invalid_independent_row',
      'Bad Independent Mod',
      null,
      'Must not have study types',
      'independent',
      'vanilla',
      JSON.stringify(['multiple_choice']),
      1,
      0,
      'export function renderIndependent() {}',
      now,
      now,
    ]
  );
  const catalogWithIssue = repo.getGameModuleCatalog();
  assert.equal(catalogWithIssue.modules.some((m) => m.id === 'invalid_independent_row'), false);
  assert.ok(catalogWithIssue.issues.some((issue) => issue.includes('Bad Independent Mod')));
  sqlite.raw.run(`DELETE FROM game_modules WHERE id = 'invalid_independent_row'`);

  // Built-in standard cannot be overwritten by custom save or compiled install
  await assert.rejects(
    () =>
      repo.saveCustomGameModule({
        id: 'standard',
        name: 'Override Standard',
        description: 'No',
        framework: 'vanilla',
        supported_types: ['multiple_choice'],
        installed: true,
        source_code: 'export function renderGame() {}',
      }),
    /cannot be overwritten/i
  );

  // Explicit corrupted/unknown discriminator in DB surfaces recoverable error rather than coercing
  sqlite.raw.run(`UPDATE game_modules SET game_type = 'corrupt_type' WHERE id = ?`, [savedCustom.id]);
  assert.throws(() => repo.listGameModules(), /Unsupported game integration type/i);
  sqlite.raw.run(`UPDATE game_modules SET game_type = 'standard_study' WHERE id = ?`, [savedCustom.id]);

  // Valid portable game package installs cleanly as standard_study
  const artifactContent = JSON.stringify({
    contract: 'studyverse-local-compiled-preview-v1',
    schema_version: 1,
    compiler: 'esbuild-wasm-0.25.12',
    sdk_protocol: 'studyverse-module-learner-v1',
    item_type: 'multiple_choice',
    entry_path: 'src/main.js',
    source_sha256_hex: 'a'.repeat(64),
    preview_only: true,
    independently_signed: false,
    installable_game_package: false,
    official_grading_enabled: false,
    sections: {
      logic: 'console.log("hi");',
      markup: '<div>Hi</div>',
      style: '.box{}',
      settings: JSON.stringify({ gameMode: 'general', previewOnly: true }),
    },
  });
  const packageHash = createHash('sha256').update(artifactContent).digest('hex');
  const portableRaw = JSON.stringify({
    contract: 'studyverse-playable-game-v1',
    game_id: '12345678-1234-4234-8234-123456789abc',
    version: 1,
    item_type: 'multiple_choice',
    package_sha256_hex: packageHash,
    artifact_content: artifactContent,
  });
  const portableMod = await repo.installPortableGamePackage(portableRaw, 'Portable Sample');
  assert.equal(portableMod.game_type, 'standard_study');
  assert.equal(portableMod.is_compiled_app, true);
  assert.deepEqual(portableMod.supported_types, ['multiple_choice']);

  sqlite.close();
});


test('legacy retired built-ins remain archived across restore and reopen, without replacing Study Standard', async () => {
  const sqlite = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  const repo = new StudyRepository(sqlite);
  await repo.ensureBuiltinGameModules();
  const backup = repo.exportFullBackup();
  const standard = backup.game_modules!.find((m) => m.id === 'standard')!;
  const { game_type: _legacyType, ...legacy } = standard;
  const retired = { ...legacy, id: 'car_parking', name: 'Archived Car Parking', supported_types: ['multiple_choice' as const] };
  const result = await restoreLibraryFromBackupJson(repo, JSON.stringify({ ...backup, game_modules: [retired] }));
  assert.equal(result.ok, true);
  await repo.ensureBuiltinGameModules();
  assert.deepEqual(repo.listGameModules().map((m) => m.id), ['standard']);
  assert.equal(repo.listInstalledGameModules()[0]?.id, 'standard');
  const saved = repo.exportFullBackup().game_modules!.find((m) => m.id === retired.id);
  assert.equal(saved?.name, retired.name);
  assert.equal(saved?.installed, false);
  assert.equal(saved?.game_type, 'standard_study');
  const forged = await restoreLibraryFromBackupJson(repo, JSON.stringify({
    ...backup, game_modules: [{ ...standard, is_builtin: false }]
  }));
  assert.equal(forged.ok, false);
  assert.equal(repo.listGameModules()[0]?.is_builtin, true);
  sqlite.close();
});

test('catalog isolates corrupt game metadata while keeping storage stats and restore reachable', async () => {
  const sqlite = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  const repo = new StudyRepository(sqlite);
  await repo.ensureBuiltinGameModules();
  const game = await repo.saveCustomGameModule({
    name: 'Recovery test', description: '', supported_types: ['multiple_choice'],
    installed: true, source_code: 'export function renderGame() {}'
  });
  const backup = repo.exportFullBackup();
  sqlite.raw.run("UPDATE game_modules SET game_type = 'unknown_future_type' WHERE id = ?", [game.id]);
  const catalog = repo.getGameModuleCatalog();
  assert.deepEqual(catalog.modules.map((m) => m.id), ['standard']);
  assert.match(catalog.issues.join(' '), /Unsupported game integration type/i);
  assert.equal(repo.getStorageStats().gameModules, 1);
  assert.throws(() => repo.exportFullBackup(), /Unsupported game integration type/i);
  assert.throws(() => repo.listGameModules(), /Unsupported game integration type/i);
  assert.equal((await restoreLibraryFromBackupJson(repo, JSON.stringify(backup))).ok, true);
  assert.deepEqual(repo.getGameModuleCatalog().issues, []);
  assert.ok(repo.listGameModules().some((m) => m.id === game.id));
  sqlite.close();
});

test('repository enforces authoring type bounds on writes without truncating legacy multi-type catalog records', async () => {
  const sqlite = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  const repo = new StudyRepository(sqlite);
  await repo.ensureBuiltinGameModules();

  await assert.rejects(
    () =>
      repo.saveCustomGameModule({
        name: 'Multi Reject',
        description: 'Should not truncate',
        framework: 'vanilla',
        supported_types: ['multiple_choice', 'multiple_select'],
        installed: true,
        source_code: 'export function renderGame() {}',
      }),
    /at most 1/i
  );

  await assert.rejects(
    () =>
      repo.saveCustomGameModule({
        name: 'Empty Reject',
        description: 'Should reject empty',
        framework: 'vanilla',
        supported_types: [],
        installed: true,
        source_code: 'export function renderGame() {}',
      }),
    /at least 1/i
  );

  await assert.rejects(
    () =>
      repo.installCompiledRunnableApp({
        name: 'Compiled Multi Reject',
        description: 'Should reject multi-type compiled app',
        framework: 'vanilla',
        supported_types: ['flashcard', 'ordering'],
        compiled_html: '<!doctype html><html></html>',
      }),
    /at most 1/i
  );

  const now = new Date().toISOString();
  sqlite.raw.run(
    `INSERT INTO game_modules (
      id, name, bundle_name, description, game_type, framework, supported_types_json,
      installed, is_builtin, source_code, files_json, entry_file, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
    [
      'legacy_multi_std',
      'Legacy Multi-Type Game',
      null,
      'Stored before single-type authoring enforcement',
      'standard_study',
      'vanilla',
      JSON.stringify(['flashcard', 'multiple_choice']),
      1,
      'export function renderGame() {}',
      JSON.stringify([{ path: 'src/main.js', content: 'export function renderGame() {}' }]),
      'src/main.js',
      now,
      now,
    ]
  );

  const catalog = repo.getGameModuleCatalog();
  const legacyMod = catalog.modules.find((m) => m.id === 'legacy_multi_std');
  assert.ok(legacyMod);
  assert.deepEqual(legacyMod?.supported_types, ['flashcard', 'multiple_choice']);
  const backupLegacy = repo.exportFullBackup().game_modules?.find((m) => m.id === 'legacy_multi_std');
  assert.deepEqual(backupLegacy?.supported_types, ['flashcard', 'multiple_choice']);

  sqlite.close();
});



test('delete editable code retains runnable identity and installation; invalid or stale source is not removed',async()=>{
  const backend=new MemoryPersistenceBackend(),db=await OfflineSqliteDatabase.open({backend}),repo=new StudyRepository(db);
  const input={name:'Retained game',description:'',framework:'vanilla' as const,supported_types:['multiple_choice' as const],installed:true,source_code:'export function renderGame(ctx) { ctx.container.textContent = "Ready"; }'};
  try{
    const saved=await repo.saveCustomGameModule(input);
    const stale=repo.getProjectAssetSaveToken(saved.id)!;
    await repo.saveCustomGameModule({...input,id:saved.id,name:'Updated game'});
    await assert.rejects(()=>repo.retainRunnableAndDeleteSource(stale),/changed|conflict|reload/i);
    const current=repo.getProjectAssetSaveToken(saved.id)!;
    await repo.retainRunnableAndDeleteSource(current);
    const reopened=await OfflineSqliteDatabase.open({backend});
    try{
      const fresh=new StudyRepository(reopened),game=fresh.listGameModules().find(m=>m.id===saved.id)!;
      assert.equal(game.name,'Updated game');assert.equal(game.installed,true);assert.equal(game.is_compiled_app,true);
      assert.equal(game.source_code,'');assert.equal(game.files,undefined);assert.ok(game.compiled_html?.includes('STUDYVERSE_MANIFEST_START'));
      const raw=reopened.raw.exec('SELECT source_code,files_json,entry_file FROM game_modules WHERE id=?',[saved.id])[0].values[0];
      assert.deepEqual(raw,['',null,null]);
      await assert.rejects(()=>fresh.saveCustomGameModule({...input,id:saved.id}),/editable/i);
      assert.equal(fresh.exportFullBackup().game_modules?.find(m=>m.id===saved.id)?.compiled_html,game.compiled_html);
    }finally{reopened.close();}
    const invalid=await repo.saveCustomGameModule({...input,source_code:'export function renderGame( {'});
    await assert.rejects(()=>repo.retainRunnableAndDeleteSource(repo.getProjectAssetSaveToken(invalid.id)!),/project errors/i);
    assert.equal(repo.listGameModules().find(m=>m.id===invalid.id)?.source_code,invalid.source_code);
  }finally{db.close();}
});

test('shared catalog installation rejects stale Standard card and exact revision, preserves built-in and rejects missing module',async()=>{
  const db=await OfflineSqliteDatabase.open({backend:new MemoryPersistenceBackend()}),repo=new StudyRepository(db);
  try{
    await repo.ensureBuiltinGameModules();
    const input={name:'Original',description:'',framework:'vanilla' as const,supported_types:['multiple_choice' as const],installed:false,source_code:'export function renderGame(ctx) {}'};
    const saved=await repo.saveCustomGameModule(input),stale=repo.getProjectAssetSaveToken(saved.id)!;
    const revised=await repo.saveCustomGameModule({...input,id:saved.id,name:'Revised'});
    await assert.rejects(()=>repo.setCatalogGameModuleInstalled(saved,true),LocalLibraryConflictError);
    await assert.rejects(()=>repo.setCatalogGameModuleInstalled(revised,true,stale),LocalLibraryConflictError);
    assert.equal(repo.listGameModules().find(m=>m.id===saved.id)?.installed,false);
    const installed=await repo.setCatalogGameModuleInstalled(revised,true);
    assert.equal(installed.installed,true);assert.equal(installed.name,'Revised');
    await assert.rejects(()=>repo.setCatalogGameModuleInstalled(revised,false),LocalLibraryConflictError);
    assert.equal((await repo.setCatalogGameModuleInstalled(installed,false)).installed,false);
    const builtin=repo.listGameModules().find(m=>m.id==='standard')!;
    await assert.rejects(()=>repo.setCatalogGameModuleInstalled(builtin,false),/built-in/i);
    await repo.setGameModuleInstalled('standard',false);
    assert.equal(repo.listGameModules().find(m=>m.id==='standard')?.installed,true);
    await assert.rejects(()=>repo.setGameModuleInstalled('missing',true),LocalLibraryConflictError);
  }finally{db.close();}
});

test('shared catalog installation dispatches each study-free or study-enabled source through its own validator',async()=>{
  const db=await OfflineSqliteDatabase.open({backend:new MemoryPersistenceBackend()}),repo=new StudyRepository(db);
  try{
    const session=createSessionStarter(['multiple_choice'],'vanilla');
    const adventure=createAdventureStarter(['multiple_choice'],'vanilla');
    const independent=createIndependentStarter('vanilla');
    const base={description:'',framework:'vanilla' as const,installed:false};
    const records=[
      await repo.saveSessionSourceProject({...base,name:'Session',supported_types:['multiple_choice'],source_code:session.files.find(f=>f.path===session.entryFile)!.content,files:session.files,entry_file:session.entryFile},null),
      await repo.saveAdventureSourceProject({...base,name:'Adventure',supported_types:['multiple_choice'],state_version:adventure.stateVersion,source_code:adventure.files.find(f=>f.path===adventure.entryFile)!.content,files:adventure.files,entry_file:adventure.entryFile},null),
      await repo.saveIndependentSourceProject({...base,name:'Independent',supported_types:[],state_version:independent.stateVersion,source_code:independent.files.find(f=>f.path===independent.entryFile)!.content,files:independent.files,entry_file:independent.entryFile},null)
    ];
    for(const record of records){
      const expected=repo.getProjectAssetSaveToken(record.id)!;
      const installed=await repo.setCatalogGameModuleInstalled(record,true,expected);
      assert.equal(installed.id,record.id);assert.equal(installed.game_type,record.game_type);assert.equal(installed.installed,true);
      await assert.rejects(()=>repo.setCatalogGameModuleInstalled(record,false,expected),LocalLibraryConflictError);
      const uninstalled=await repo.setCatalogGameModuleInstalled(installed,false);
      assert.equal(uninstalled.installed,false);assert.deepEqual(uninstalled.files,record.files);
    }
    assert.equal(repo.listStudySets().length,0);
  }finally{db.close();}
});

test('P09.2 Standard retainRunnableAndDeleteSource embeds PNG assets, clears binary refs, and returns fresh committed row', async () => {
  const backend = new MemoryPersistenceBackend();
  const db = await OfflineSqliteDatabase.open({ backend });
  const repo = new StudyRepository(db);
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  (globalThis as unknown as { createImageBitmap: () => Promise<{ width: number; height: number; close: () => void }> }).createImageBitmap = async () => ({
    width: 1,
    height: 1,
    close: () => {},
  });
  try {
    await repo.ensureBuiltinGameModules();
    const pngBytes = Uint8Array.from(
      atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='),
      (c) => c.charCodeAt(0)
    );
    const saved = await repo.saveCustomGameModuleWithAssets(
      {
        name: 'PNG Retained App',
        description: 'Texture game',
        framework: 'vanilla',
        supported_types: ['multiple_choice'],
        installed: false,
        source_code: 'export function renderGame(ctx) { ctx.container.textContent = window.StudyVerseAssets.getImageUrl("assets/tile.png"); }',
      },
      {
        expected: null,
        inputs: [{ path: 'assets/tile.png', bytes: pngBytes }],
        budget: LIBRARY_BACKUP_LIMITS.project,
      }
    );
    assert.deepEqual(repo.listAssetBearingModuleIds(), [saved.module.id]);

    const installed = await repo.setCatalogGameModuleInstalled(
      saved.module,
      true,
      repo.getProjectAssetSaveToken(saved.module.id)!
    );
    assert.equal(installed.installed, true);

    const retainToken = repo.verifyDisplayedModuleToken(installed);
    const retained = await repo.retainRunnableAndDeleteSource(retainToken);
    assert.equal(retained.is_compiled_app, true);
    assert.equal(retained.installed, true);
    assert.equal(retained.source_code, '');
    assert.equal(retained.files, undefined);
    assert.ok(retained.compiled_html?.includes('STUDYVERSE_PNG_ASSETS_START'));
    assert.deepEqual(repo.listAssetBearingModuleIds(), []);

    // Returned row must carry the fresh updated_at so immediate library toggle works
    const toggled = await repo.setCatalogGameModuleInstalled(retained, false);
    assert.equal(toggled.installed, false);
    assert.equal(toggled.is_compiled_app, true);
  } finally {
    globalThis.createImageBitmap = originalCreateImageBitmap;
    db.close();
  }
});

test('P09.2 Session, Adventure, and Independent retain-runnable and delete enforce category and CAS boundaries while keeping study data safe', async () => {
  const db = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  const repo = new StudyRepository(db);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('studyverse-adventure-host')) {
      return new Response('/* adventure host test stub */ var StudyVerseAdventureStandalone={startStandaloneAdventure:function(){}};');
    }
    if (url.includes('studyverse-independent-host')) {
      return new Response('/* independent host test stub */ var StudyVerseIndependentStandalone={startStandaloneIndependent:function(){}};');
    }
    return new Response('Not found', { status: 404 });
  };
  try {
    await repo.ensureBuiltinGameModules();
    const set = await repo.createStudySet({
      title: 'Preserved Physics',
      description: '',
      subject: 'Physics',
      tags: [],
      items: [CANONICAL_SEED_FIXTURE.items[1]],
    });
    const officialSession = await repo.recordStudySession({
      studySetId: set.id,
      mode: 'standard_practice',
      startedAt: '2026-12-07T00:00:00.000Z',
      attempts: [{
        studySetId: set.id,
        studyItemId: set.items[0].id,
        itemType: 'multiple_choice',
        strategy: 'single_choice',
        userResponse: { kind: 'single_choice', choiceId: 'b' },
        isCorrect: true,
        isCompletionOnly: false,
        score: 1,
      }],
    });

    const std = await repo.saveCustomGameModule({
      name: 'Standard Only',
      description: '',
      framework: 'vanilla',
      supported_types: ['multiple_choice'],
      installed: false,
      source_code: 'export function renderGame(ctx) {}',
    });

    const sessStarter = createSessionStarter(['flashcard', 'multiple_choice'], 'vanilla');
    const sess = await repo.saveSessionSourceProject({
      name: 'Session Project',
      description: '',
      framework: 'vanilla',
      supported_types: ['flashcard', 'multiple_choice'],
      installed: false,
      source_code: sessStarter.files.find((f) => f.path === sessStarter.entryFile)!.content,
      files: sessStarter.files,
      entry_file: sessStarter.entryFile,
    }, null);

    const advStarter = createAdventureStarter(['multiple_choice'], 'vanilla');
    const adv = await repo.saveAdventureSourceProject({
      name: 'Adventure Project',
      description: '',
      framework: 'vanilla',
      supported_types: ['multiple_choice'],
      state_version: 3,
      installed: false,
      source_code: advStarter.files.find((f) => f.path === advStarter.entryFile)!.content,
      files: advStarter.files,
      entry_file: advStarter.entryFile,
    }, null);
    const advInstalled = await repo.setAdventureProjectInstalled(repo.getProjectAssetSaveToken(adv.id)!, true);
    const advLaunchToken = repo.getAdventureLaunchToken(adv.id);
    const advScope = { moduleId: adv.id, integrationType: 'study_adventure' as const };
    assert.equal(
      (await repo.createScopedGameSavePort(advLaunchToken).write({
        scope: advScope,
        expectedRevision: null,
        stateVersion: 3,
        state: { chapter: 2 },
        expectedLaunchToken: advLaunchToken ?? undefined,
      })).ok,
      true
    );
    await repo.recordAdventureActivityCompletion({
      activityId: 'act_keep_retain',
      moduleId: adv.id,
      studySetId: set.id,
      completionFingerprint: 'fp_keep_retain',
      startedAt: '2026-12-07T00:05:00.000Z',
      attempts: [{
        studySetId: set.id,
        studyItemId: set.items[0].id,
        itemType: 'multiple_choice',
        strategy: 'single_choice',
        userResponse: { kind: 'single_choice', choiceId: 'b' },
        isCorrect: true,
        isCompletionOnly: false,
        score: 1,
      }],
      summary: {
        completedCount: 1,
        gradedCount: 1,
        correctCount: 1,
        avgAccuracy: 100,
        completionUnits: 1,
        gradedUnits: 1,
      },
    });

    const indStarter = createIndependentStarter('vanilla');
    const ind = await repo.saveIndependentSourceProject({
      name: 'Independent Project',
      description: '',
      framework: 'vanilla',
      supported_types: [],
      state_version: 2,
      installed: false,
      source_code: indStarter.files.find((f) => f.path === indStarter.entryFile)!.content,
      files: indStarter.files,
      entry_file: indStarter.entryFile,
    }, null);
    const indInstalled = await repo.setIndependentProjectInstalled(repo.getProjectAssetSaveToken(ind.id)!, true);
    const indLaunchToken = repo.getAdventureLaunchToken(ind.id);
    const indScope = { moduleId: ind.id, integrationType: 'independent' as const };
    assert.equal(
      (await repo.createScopedGameSavePort(indLaunchToken).write({
        scope: indScope,
        expectedRevision: null,
        stateVersion: 2,
        state: { level: 5 },
        expectedLaunchToken: indLaunchToken ?? undefined,
      })).ok,
      true
    );

    // Cross-category delete guards
    await assert.rejects(() => repo.deleteSessionProject(repo.getProjectAssetSaveToken(std.id)!), /Study Session/i);
    await assert.rejects(() => repo.deleteAdventureProject(repo.getProjectAssetSaveToken(sess.id)!), /Study Adventure/i);
    await assert.rejects(() => repo.deleteIndependentProject(repo.getProjectAssetSaveToken(adv.id)!), /Independent/i);

    // Session delete
    const staleSess = repo.getProjectAssetSaveToken(sess.id)!;
    await repo.setSessionSourceProjectInstalled(staleSess, true);
    await assert.rejects(() => repo.deleteSessionProject(staleSess), LocalLibraryConflictError);
    await repo.deleteSessionProject(repo.getProjectAssetSaveToken(sess.id)!);
    assert.equal(repo.getSavedSessionProject(sess.id), undefined);

    // Retain Adventure runnable preserves installed, state_version, save state, and receipts
    const retainedAdv = await repo.retainAdventureRunnableAndDeleteSource(repo.verifyDisplayedModuleToken(advInstalled));
    assert.equal(retainedAdv.is_compiled_app, true);
    assert.equal(retainedAdv.installed, true);
    assert.equal(retainedAdv.state_version, 3);
    assert.equal(retainedAdv.source_code, '');
    assert.equal(retainedAdv.files, undefined);
    assert.deepEqual((await repo.readGameSave(advScope))?.state, { chapter: 2 });
    assert.equal(repo.listActivityReceipts(adv.id).length, 1);

    // Retain Independent runnable preserves installed, state_version, and save state
    const retainedInd = await repo.retainIndependentRunnableAndDeleteSource(repo.verifyDisplayedModuleToken(indInstalled));
    assert.equal(retainedInd.is_compiled_app, true);
    assert.equal(retainedInd.installed, true);
    assert.equal(retainedInd.state_version, 2);
    assert.equal(retainedInd.source_code, '');
    assert.deepEqual((await repo.readGameSave(indScope))?.state, { level: 5 });

    // Full delete removes saves & receipts for deleted modules while preserving official study sets/sessions
    await repo.deleteAdventureProject(repo.verifyDisplayedModuleToken(retainedAdv));
    await repo.deleteIndependentProject(repo.verifyDisplayedModuleToken(retainedInd));
    assert.equal(repo.getSavedAdventureProject(adv.id), undefined);
    assert.equal(repo.getSavedIndependentProject(ind.id), undefined);
    assert.equal(await repo.readGameSave(advScope), null);
    assert.equal(await repo.readGameSave(indScope), null);
    assert.equal(repo.listActivityReceipts(adv.id).length, 0);
    assert.equal(repo.listStudySets().length, 1);
    assert.ok(officialSession);
    assert.equal(repo.getStorageStats().studySessions, 2);

    // verifyDisplayedModuleToken rejects stale displayed module snapshot
    const updatedStd = await repo.saveCustomGameModule({
      id: std.id,
      name: 'Standard Mutated',
      description: '',
      framework: 'vanilla',
      supported_types: ['multiple_choice'],
      installed: false,
      source_code: 'export function renderGame(ctx) {}',
    });
    assert.throws(() => repo.verifyDisplayedModuleToken(std), LocalLibraryConflictError);
    assert.equal(repo.verifyDisplayedModuleToken(updatedStd).moduleId, std.id);
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
  }
});

