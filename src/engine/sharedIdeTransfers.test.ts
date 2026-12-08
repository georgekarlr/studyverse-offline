import test from 'node:test';
import assert from 'node:assert/strict';
import { tryGetGameIdePolicy } from './gameIdePolicy';
import {
  buildCategorySampleRunnableHtml,
  buildEditableModuleJsonPayload,
  buildSavedCategoryRunnableHtml,
  parseEditableModuleJsonImport,
  prepareGithubFolderImport,
  prepareGithubFolderPull,
  saveCategorySourceModule,
} from './sharedIdeTransfers';
import {
  CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
  LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS,
  getStandaloneSessionModeOptions,
} from './runtime/sessionCompatibility';
import { parseSessionRunnableApp } from './runtime/sessionRunnableImport';
import {
  LocalLibraryConflictError,
  MemoryPersistenceBackend,
  OfflineSqliteDatabase,
} from '../persistence/sqliteDatabase';
import { StudyRepository } from '../persistence/repository';

const getPolicy = (id: 'standard_study' | 'study_session') => {
  const res = tryGetGameIdePolicy(id);
  assert.equal(res.ok, true);
  if (!res.ok) throw Error(`Missing policy ${id}`);
  return res.policy;
};

test('JSON source export/import round-trips metadata, preserves empty files, and rejects cross-category modules', () => {
  const std = getPolicy('standard_study');
  const ses = getPolicy('study_session');

  const sesPayload = buildEditableModuleJsonPayload({
    policyId: 'study_session',
    name: 'Boss Arena Source',
    bundleName: 'Arena Pack',
    description: 'Continuous combat session',
    framework: 'react',
    supportedTypes: ['flashcard', 'multiple_choice', 'ordering'],
    entryFile: 'src/SessionGame.jsx',
    files: [
      { path: 'src/SessionGame.jsx', content: 'export function SessionGame() { return null; }' },
      { path: 'src/helpers.js', content: 'export const v = 1;' },
    ],
    sourceCode: 'export function SessionGame() { return null; }',
    sessionRequirements: CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
  });

  const sesRaw = JSON.stringify(sesPayload);
  const sesParsed = parseEditableModuleJsonImport(sesRaw, ses);
  assert.equal(sesParsed.ok, true);
  if (!sesParsed.ok) return;
  assert.equal(sesParsed.parsed.name, 'Boss Arena Source');
  assert.equal(sesParsed.parsed.framework, 'react');
  assert.deepEqual(sesParsed.parsed.supportedTypes, ['flashcard', 'multiple_choice', 'ordering']);
  assert.deepEqual(
    sesParsed.parsed.sessionRequirements,
    CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS
  );
  assert.equal(sesParsed.parsed.files.length, 2);

  // Cross-category rejection: Session JSON into Standard IDE, Standard JSON into Session IDE.
  const crossStd = parseEditableModuleJsonImport(sesRaw, std);
  assert.equal(crossStd.ok, false);

  const stdPayload = buildEditableModuleJsonPayload({
    policyId: 'standard_study',
    name: 'Quiz Game',
    bundleName: '',
    description: 'Single-item',
    framework: 'vanilla',
    supportedTypes: ['multiple_choice'],
    entryFile: 'game.js',
    files: [{ path: 'game.js', content: 'export function renderGame(){}' }],
    sourceCode: 'export function renderGame(){}',
  });
  const crossSes = parseEditableModuleJsonImport(JSON.stringify(stdPayload), ses);
  assert.equal(crossSes.ok, false);

  // Legacy Standard JSON without game_type works in Standard, rejected in Session.
  const legacyUntagged = JSON.stringify({
    name: 'Legacy Quiz',
    description: 'Old export',
    framework: 'vanilla',
    supported_types: ['flashcard'],
    entry_file: 'game.js',
    files: [{ path: 'game.js', content: 'export function renderGame(){}' }],
  });
  assert.equal(parseEditableModuleJsonImport(legacyUntagged, std).ok, true);
  assert.equal(parseEditableModuleJsonImport(legacyUntagged, ses).ok, false);

  // Empty files array round-trips empty without synthesizing phantom starters.
  const emptyJson = JSON.stringify({
    name: 'Blank Draft',
    game_type: 'study_session',
    framework: 'vanilla',
    supported_types: ['flashcard'],
    files: [],
  });
  const emptyImported = parseEditableModuleJsonImport(emptyJson, ses);
  assert.equal(emptyImported.ok, true);
  if (emptyImported.ok) {
    assert.equal(emptyImported.parsed.files.length, 0);
    assert.equal(emptyImported.parsed.entryFile, '');
  }

  // Path traversal rejected inside JSON import.
  const badPathJson = JSON.stringify({
    name: 'Evil Draft',
    game_type: 'standard_study',
    framework: 'vanilla',
    supported_types: ['multiple_choice'],
    entry_file: '../escape.js',
    files: [{ path: '../escape.js', content: 'alert(1)' }],
  });
  assert.equal(parseEditableModuleJsonImport(badPathJson, std).ok, false);
});

test('GitHub folder import & pull validate category manifests, confirm missing Session metadata, and filter disallowed files', () => {
  const std = getPolicy('standard_study');
  const ses = getPolicy('study_session');

  // Session folder WITH studyverse.game.json declaring multi-type & continuous requirements.
  const withManifest = prepareGithubFolderImport(
    {
      skipped: 0,
      files: [
        {
          path: 'studyverse.game.json',
          content: JSON.stringify({
            game_type: 'study_session',
            name: 'Boss Arena GitHub',
            framework: 'vanilla',
            supported_types: ['flashcard', 'multiple_choice', 'fill_blank'],
            entry_file: 'src/main.js',
            session_requirements: CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
          }),
        },
        { path: 'src/main.js', content: 'export function renderSession(ctx) {}' },
        { path: 'extra.html', content: '<html></html>' },
      ],
    },
    ses
  );
  assert.equal(withManifest.name, 'Boss Arena GitHub');
  assert.equal(withManifest.requiresSessionMetadataConfirmation, false);
  assert.deepEqual(withManifest.supportedTypes, ['flashcard', 'multiple_choice', 'fill_blank']);
  assert.deepEqual(withManifest.sessionRequirements, CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS);
  assert.equal(withManifest.skipped, 1);
  assert.deepEqual(
    withManifest.files.map((f) => f.path),
    ['src/main.js']
  );

  // Session folder WITHOUT manifest requires explicit user metadata confirmation.
  const withoutManifest = prepareGithubFolderImport(
    {
      skipped: 0,
      files: [{ path: 'src/main.js', content: 'export function renderSession(ctx) {}' }],
    },
    ses
  );
  assert.equal(withoutManifest.requiresSessionMetadataConfirmation, true);

  // Session folder declaring supported_types ONLY (missing session_requirements) also requests confirmation.
  const missingRequirementsManifest = prepareGithubFolderImport(
    {
      skipped: 0,
      files: [
        {
          path: 'studyverse.game.json',
          content: JSON.stringify({
            game_type: 'study_session',
            name: 'Unmarked Session Repo',
            framework: 'vanilla',
            supported_types: ['multiple_choice'],
            entry_file: 'src/main.js',
          }),
        },
        { path: 'src/main.js', content: 'export function renderSession(ctx) {}' },
      ],
    },
    ses
  );
  assert.equal(missingRequirementsManifest.requiresSessionMetadataConfirmation, true);

  // Cross-category manifest fails closed.
  assert.throws(() =>
    prepareGithubFolderImport(
      {
        skipped: 0,
        files: [
          {
            path: 'studyverse.game.json',
            content: JSON.stringify({
              game_type: 'standard_study',
              framework: 'vanilla',
              supported_types: ['multiple_choice'],
            }),
          },
          { path: 'game.js', content: 'export function renderGame() {}' },
        ],
      },
      ses
    )
  );

  // Standard import accepts HTML entries.
  const stdHtmlImport = prepareGithubFolderImport(
    {
      skipped: 0,
      files: [
        {
          path: 'index.html',
          content: '<!doctype html><html><body><script type="module" src="./app.js"></script></body></html>',
        },
        { path: 'app.js', content: 'export function renderGame() {}' },
      ],
    },
    std
  );
  assert.equal(stdHtmlImport.entryFile, 'index.html');
  assert.equal(stdHtmlImport.requiresSessionMetadataConfirmation, false);

  // Pull skips .html in Session and keeps valid entry; rejects pull with zero valid entries.
  const pulled = prepareGithubFolderPull(
    {
      skipped: 0,
      files: [
        { path: 'src/main.js', content: 'export function renderSession(ctx) { /* v2 */ }' },
        { path: 'index.html', content: '<html>disallowed</html>' },
      ],
    },
    { framework: 'vanilla', entryFile: 'src/main.js' },
    ses
  );
  assert.equal(pulled.entryFile, 'src/main.js');
  assert.equal(pulled.skipped, 1);
  assert.equal(pulled.files.length, 1);

  assert.throws(() =>
    prepareGithubFolderPull(
      {
        skipped: 0,
        files: [{ path: 'index.html', content: '<html>only</html>' }],
      },
      { framework: 'vanilla', entryFile: 'src/main.js' },
      ses
    )
  );
});

test('category save enforces CAS tokens for Session and produces sample-only standalone HTML without user data', async () => {
  const db = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  const repo = new StudyRepository(db);
  const ses = getPolicy('study_session');

  try {
    // Seed a private user study set with unmistakable secret text.
    const createdSet = await repo.createStudySet({
      title: 'Private User Deck',
      subject: 'Biology',
      description: '',
      tags: [],
    });
    await repo.saveStudySetAndItems({
      id: createdSet.id,
      title: createdSet.title,
      description: '',
      subject: createdSet.subject,
      tags: [],
      items: [
        {
          data: {
            item_type: 'multiple_choice',
            content: {
              question: 'SECRET_PRIVATE_USER_QUESTION_DO_NOT_EXPORT',
              options: [
                { id: 'a', text: 'Alpha' },
                { id: 'b', text: 'Beta' },
              ],
            },
            answer_key: {
              grading_policy: 'auto',
              evaluator: { strategy: 'single_choice', correct_choice_id: 'a' },
            },
          },
        },
      ],
    });

    const starter = ses.buildStarterProject('vanilla', ['flashcard', 'multiple_choice']);
    const saved = await saveCategorySourceModule(repo, {
      policyId: 'study_session',
      name: 'Session Parity Export',
      bundleName: '',
      description: 'Standalone check',
      framework: 'vanilla',
      supportedTypes: ['flashcard', 'multiple_choice'],
      installed: false,
      entryFile: starter.entryFile,
      files: starter.files,
      entryContent: starter.files[0].content,
      sessionRequirements: CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
      expectedToken: null,
    });
    assert.equal(saved.module.installed, false);
    assert.deepEqual(
      saved.module.session_requirements,
      CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS
    );

    const token1 = repo.getProjectAssetSaveToken(saved.module.id)!;
    await saveCategorySourceModule(repo, {
      policyId: 'study_session',
      editingId: saved.module.id,
      name: 'Session Parity Export v2',
      bundleName: '',
      description: 'Updated',
      framework: 'vanilla',
      supportedTypes: ['flashcard', 'multiple_choice'],
      installed: false,
      entryFile: starter.entryFile,
      files: starter.files,
      entryContent: starter.files[0].content,
      sessionRequirements: CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
      expectedToken: token1,
    });

    // Stale CAS token must fail.
    await assert.rejects(
      () =>
        saveCategorySourceModule(repo, {
          policyId: 'study_session',
          editingId: saved.module.id,
          name: 'Stale Overwrite',
          bundleName: '',
          description: '',
          framework: 'vanilla',
          supportedTypes: ['flashcard', 'multiple_choice'],
          installed: false,
          entryFile: starter.entryFile,
          files: starter.files,
          entryContent: starter.files[0].content,
          expectedToken: token1,
        }),
      (err) => err instanceof LocalLibraryConflictError
    );

    const prevFetch = globalThis.fetch;
    globalThis.fetch = async (input: RequestInfo | URL) => {
      if (String(input) === '/assets/studyverse-session-host-v1.js') {
        return new Response('/* stub */window.StudyVerseSessionStandalone={startStandaloneSession(){}};');
      }
      throw new Error(`Unexpected fetch: ${String(input)}`);
    };
    try {
      // Sample-only standalone HTML from draft & saved module excludes private study set content.
      const draftHtml = await buildCategorySampleRunnableHtml('study_session', {
        name: 'Unsaved Continuous Draft',
        bundleName: null,
        description: '',
        framework: 'vanilla',
        supportedTypes: ['flashcard', 'multiple_choice'],
        files: starter.files,
        entryFile: starter.entryFile,
        sourceCode: starter.files[0].content,
        sessionRequirements: CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
      });
      assert.equal(draftHtml.includes('SECRET_PRIVATE_USER_QUESTION_DO_NOT_EXPORT'), false);
      const parsedDraft = parseSessionRunnableApp(draftHtml);
      assert.deepEqual(
        parsedDraft.manifest.session_requirements,
        CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS
      );
      const standaloneOptions = getStandaloneSessionModeOptions(
        parsedDraft.manifest.session_requirements
      );
      assert.equal(standaloneOptions.requiresContinuousEncounter, true);
      assert.deepEqual(
        standaloneOptions.options.map((o) => o.value),
        ['encounter_completion', 'encounter_mastery']
      );

      const latestMod = repo.getSavedSessionProject(saved.module.id)!;
      const savedHtml = await buildSavedCategoryRunnableHtml('study_session', latestMod);
      assert.equal(savedHtml.includes('SECRET_PRIVATE_USER_QUESTION_DO_NOT_EXPORT'), false);
      assert.equal(parseSessionRunnableApp(savedHtml).manifest.name, 'Session Parity Export v2');

      // Unmarked draft/saved editable Session Games export with v2 continuous default while stored record stays unmarked.
      const unmarkedDraftHtml = await buildCategorySampleRunnableHtml('study_session', {
        name: 'Unmarked Session Draft',
        bundleName: null,
        description: '',
        framework: 'vanilla',
        supportedTypes: ['flashcard', 'multiple_choice'],
        files: starter.files,
        entryFile: starter.entryFile,
        sourceCode: starter.files[0].content,
      });
      assert.deepEqual(
        parseSessionRunnableApp(unmarkedDraftHtml).manifest.session_requirements,
        CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS
      );

      const unmarkedSaved = await saveCategorySourceModule(repo, {
        policyId: 'study_session',
        name: 'Unmarked Saved Session',
        bundleName: '',
        description: '',
        framework: 'vanilla',
        supportedTypes: ['multiple_choice'],
        installed: false,
        entryFile: starter.entryFile,
        files: starter.files,
        entryContent: starter.files[0].content,
        expectedToken: null,
      });
      assert.equal(unmarkedSaved.module.session_requirements, undefined);
      const unmarkedSavedHtml = await buildSavedCategoryRunnableHtml(
        'study_session',
        repo.getSavedSessionProject(unmarkedSaved.module.id)!
      );
      assert.deepEqual(
        parseSessionRunnableApp(unmarkedSavedHtml).manifest.session_requirements,
        CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS
      );
      assert.equal(
        repo.getSavedSessionProject(unmarkedSaved.module.id)?.session_requirements,
        undefined
      );

      // Explicit Legacy Normal-only requirement is preserved in standalone export.
      const legacyNormalHtml = await buildCategorySampleRunnableHtml('study_session', {
        name: 'Legacy Normal Session',
        bundleName: null,
        description: '',
        framework: 'vanilla',
        supportedTypes: ['multiple_choice'],
        files: starter.files,
        entryFile: starter.entryFile,
        sourceCode: starter.files[0].content,
        sessionRequirements: LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS,
      });
      assert.deepEqual(
        parseSessionRunnableApp(legacyNormalHtml).manifest.session_requirements,
        LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS
      );
    } finally {
      globalThis.fetch = prevFetch;
    }
  } finally {
    db.close();
  }
});

test('Session save and runnable export reject supplied binary assets before persistence or build', async () => {
  const starter = getPolicy('study_session').buildStarterProject('vanilla', ['flashcard']);
  const assets = [{ descriptor: { path: 'assets/hero.glb', mediaType: 'model/gltf-binary' as const, byteLength: 1, sha256: '0'.repeat(64) }, bytes: new Uint8Array([0]) }];
  const base = { name: 'Asset candidate', bundleName: '', description: '', framework: 'vanilla' as const, supportedTypes: ['flashcard' as const], files: starter.files, entryFile: starter.entryFile };
  let writes = 0;
  const repo = { saveSessionSourceProject() { writes++; throw Error('Unexpected write'); } } as unknown as StudyRepository;
  await assert.rejects(() => saveCategorySourceModule(repo, { ...base, policyId: 'study_session', installed: false, entryContent: starter.files[0].content, expectedToken: null, draftTextures: assets }), /binary assets are not enabled/i);
  assert.equal(writes, 0);
  await assert.rejects(() => buildCategorySampleRunnableHtml('study_session', { ...base, sourceCode: starter.files[0].content, textures: assets }), /binary assets are not enabled/i);
  await assert.rejects(() => buildSavedCategoryRunnableHtml('study_session', {} as Parameters<typeof buildSavedCategoryRunnableHtml>[1], assets), /binary assets are not enabled/i);
});
