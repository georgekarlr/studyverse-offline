import test from 'node:test';
import assert from 'node:assert/strict';
import { tryGetGameIdePolicy } from './gameIdePolicy';
import {
  createEmptyIdeProjectTree,
  mutateSharedIdeFileTree,
  validateProjectTreeForSaveOrRun,
} from './sharedIdeProject';
import {
  createDraftSnapshotFromModule,
  getDirtyFilePaths,
  isGameProjectDraftDirty,
  serializeGameProjectDraft,
  type GameProjectDraftSnapshot,
} from './gameProjectDraft';
import {
  CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
  makeContinuousSessionRequirements,
  resolveSessionSelectionDefaults,
} from './runtime/sessionCompatibility';
import { CANONICAL_SEED_FIXTURE } from '../data/seedStudySet';

const CATEGORIES = ['standard_study', 'study_session'] as const;

for (const category of CATEGORIES) {
  test(`${category}: empty baseline has zero files/entry, metadata changes keep it empty, and explicit starter populates valid runnable project`, () => {
    const policyRes = tryGetGameIdePolicy(category);
    assert.equal(policyRes.ok, true);
    if (!policyRes.ok) return;
    const policy = policyRes.policy;

    const empty = createEmptyIdeProjectTree(policy.defaultFramework);
    assert.equal(empty.files.length, 0);
    assert.equal(empty.folders.length, 0);
    assert.equal(empty.tabs.length, 0);
    assert.equal(empty.active, '');
    assert.equal(empty.entryFile, '');

    const emptyCheck = validateProjectTreeForSaveOrRun(empty, policy.filePolicy);
    assert.equal(emptyCheck.ok, false);

    // Changing framework on an empty draft does not conjure phantom files or entries.
    for (const fw of policy.frameworks) {
      const switched = { ...empty, framework: fw.id };
      assert.equal(switched.files.length, 0);
      assert.equal(switched.entryFile, '');

      const starter = policy.buildStarterProject(fw.id, policy.defaultSupportedTypes);
      assert.ok(starter.files.length >= 1, `${category}/${fw.id} starter should have files`);
      assert.ok(
        policy.filePolicy.isAllowedEntryPath(fw.id, starter.entryFile),
        `${category}/${fw.id} starter entry ${starter.entryFile} should be allowed`
      );
      const runCheck = validateProjectTreeForSaveOrRun(
        { framework: fw.id, files: starter.files, entryFile: starter.entryFile },
        policy.filePolicy
      );
      assert.equal(runCheck.ok, true, `${category}/${fw.id} starter failed validation`);
    }
  });

  test(`${category}: shared file tree reducer, dirty tracking, and delete-to-empty parity`, () => {
    const policyRes = tryGetGameIdePolicy(category);
    assert.equal(policyRes.ok, true);
    if (!policyRes.ok) return;
    const policy = policyRes.policy;

    let tree = createEmptyIdeProjectTree(policy.defaultFramework);
    const createdFolder = mutateSharedIdeFileTree(
      tree,
      { kind: 'createFolder', path: 'src/helpers' },
      policy.filePolicy
    );
    assert.equal(createdFolder.ok, true);
    if (!createdFolder.ok) return;
    tree = createdFolder.tree;
    assert.deepEqual(tree.folders, ['src', 'src/helpers']);

    const createdEntry = mutateSharedIdeFileTree(
      tree,
      { kind: 'create', path: 'src/main.js', content: '// entry\n' },
      policy.filePolicy
    );
    assert.equal(createdEntry.ok, true);
    if (!createdEntry.ok) return;
    tree = createdEntry.tree;
    assert.equal(tree.entryFile, 'src/main.js');
    assert.equal(tree.active, 'src/main.js');

    const duplicated = mutateSharedIdeFileTree(
      tree,
      { kind: 'duplicate', path: 'src/main.js' },
      policy.filePolicy
    );
    assert.equal(duplicated.ok, true);
    if (!duplicated.ok) return;
    tree = duplicated.tree;
    assert.equal(tree.files.length, 2);

    const renamed = mutateSharedIdeFileTree(
      tree,
      { kind: 'rename', path: 'src/main.copy.js', next: 'src/helpers/backup.js' },
      policy.filePolicy
    );
    assert.equal(renamed.ok, true);
    if (!renamed.ok) return;
    tree = renamed.tree;
    assert.ok(tree.files.some((f) => f.path === 'src/helpers/backup.js'));

    // Deleting current entry selects deterministic next valid entry.
    const delPrimary = mutateSharedIdeFileTree(
      tree,
      { kind: 'delete', path: 'src/main.js' },
      policy.filePolicy
    );
    assert.equal(delPrimary.ok, true);
    if (!delPrimary.ok) return;
    tree = delPrimary.tree;
    assert.equal(tree.entryFile, 'src/helpers/backup.js');

    // Deleting the last script file returns to empty draft state without phantom entry.
    const delLast = mutateSharedIdeFileTree(
      tree,
      { kind: 'delete', path: 'src/helpers/backup.js' },
      policy.filePolicy
    );
    assert.equal(delLast.ok, true);
    if (!delLast.ok) return;
    tree = delLast.tree;
    assert.equal(tree.files.length, 0);
    assert.equal(tree.entryFile, '');
    assert.equal(tree.active, '');

    // Dirty tracking snapshot parity.
    const starter = policy.buildStarterProject(policy.defaultFramework, policy.defaultSupportedTypes);
    const baseline: GameProjectDraftSnapshot = {
      integrationType: category,
      projectId: 'mod_1',
      name: 'Parity Game',
      bundleName: '',
      description: 'Desc',
      framework: policy.defaultFramework,
      supportedTypes: [...policy.defaultSupportedTypes],
      installed: false,
      entryFile: starter.entryFile,
      files: starter.files,
      assets: [],
      sessionRequirements: undefined,
    };
    const edited: GameProjectDraftSnapshot = {
      ...baseline,
      files: baseline.files.map((f, idx) =>
        idx === 0 ? { ...f, content: `${f.content}\n// edited` } : f
      ),
    };
    assert.equal(isGameProjectDraftDirty(baseline, baseline), false);
    assert.equal(isGameProjectDraftDirty(edited, baseline), true);
    assert.deepEqual([...getDirtyFilePaths(edited.files, baseline)], [baseline.files[0].path]);
  });
}

test('session capability, multi-type metadata, dirty sessionRequirements tracking, and live test defaults', () => {
  const stdRes = tryGetGameIdePolicy('standard_study');
  const sesRes = tryGetGameIdePolicy('study_session');
  assert.equal(stdRes.ok, true);
  assert.equal(sesRes.ok, true);
  if (!stdRes.ok || !sesRes.ok) return;

  assert.equal(stdRes.policy.wizardMode, 'single_item_type');
  assert.equal(sesRes.policy.wizardMode, 'multiple_item_types');
  assert.equal(stdRes.policy.capabilities.binaryAssets, true);
  assert.equal(sesRes.policy.capabilities.binaryAssets, false);
  assert.equal(sesRes.policy.capabilities.sessionRequirements, true);
  assert.equal(stdRes.policy.capabilities.sessionRequirements, false);
  assert.equal(sesRes.policy.capabilities.githubTransfer, true);
  assert.equal(sesRes.policy.capabilities.sourceJsonTransfer, true);
  assert.equal(sesRes.policy.capabilities.downloadRunnableApp, true);

  // Sample items exist for every supported type on both policies.
  for (const item of CANONICAL_SEED_FIXTURE.items) {
    assert.equal(stdRes.policy.getSampleItem(item.item_type).item_type, item.item_type);
    assert.equal(sesRes.policy.getSampleItem(item.item_type).item_type, item.item_type);
  }

  // Changing sessionRequirements marks saved snapshot dirty and round-trips cleanly.
  const baseModSnapshot = createDraftSnapshotFromModule({
    id: 'ses_1',
    name: 'Arena',
    bundle_name: null,
    description: 'Continuous session',
    game_type: 'study_session',
    framework: 'vanilla',
    supported_types: ['flashcard', 'multiple_choice'],
    installed: false,
    is_builtin: false,
    source_code: 'export function renderSession(){}',
    files: [{ path: 'src/main.js', content: 'export function renderSession(){}' }],
    entry_file: 'src/main.js',
    created_at: '',
    updated_at: '',
    session_requirements: CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
  });

  const changedReq: GameProjectDraftSnapshot = {
    ...baseModSnapshot,
    sessionRequirements: makeContinuousSessionRequirements(['mastery'], 'mastery'),
  };
  assert.notEqual(
    serializeGameProjectDraft(baseModSnapshot),
    serializeGameProjectDraft(changedReq)
  );
  assert.equal(isGameProjectDraftDirty(changedReq, baseModSnapshot), true);

  // Live Test compatibility defaults resolve continuous Completion-first cleanly for unmarked and explicit continuous games.
  const lockedDefaults = resolveSessionSelectionDefaults({
    requirements: CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
    currentCheckMode: 'review_at_end',
    currentEncounterMode: 'standard',
    preferDefault: true,
  });
  assert.equal(lockedDefaults.checkMode, 'after_answering');
  assert.equal(lockedDefaults.encounterMode, 'completion');
  assert.equal(lockedDefaults.lockedCheckMode, 'after_answering');
  assert.deepEqual(lockedDefaults.allowedEncounterModes, ['completion', 'mastery']);

  const unmarkedDefaults = resolveSessionSelectionDefaults({
    requirements: undefined,
    currentCheckMode: 'review_at_end',
    currentEncounterMode: 'standard',
    preferDefault: true,
  });
  assert.equal(unmarkedDefaults.checkMode, 'after_answering');
  assert.equal(unmarkedDefaults.encounterMode, 'completion');
  assert.equal(unmarkedDefaults.lockedCheckMode, 'after_answering');
  assert.deepEqual(unmarkedDefaults.allowedEncounterModes, ['completion', 'mastery']);
});
