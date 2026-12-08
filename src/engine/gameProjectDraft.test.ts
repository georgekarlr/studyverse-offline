import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDraftSnapshotFromModule,
  getDirtyFilePaths,
  isGameProjectDraftDirty,
  isCurrentGameDraftOperation,
  resolveGuardedTransitionDecision,
  serializeGameProjectDraft,
  type GameProjectDraftSnapshot,
} from './gameProjectDraft';
import type { GameModuleRecord } from '../types/study';

function baseDraft(): GameProjectDraftSnapshot {
  return {
    integrationType: 'standard_study',
    projectId: 'gmod_1',
    name: 'Arcade Quiz',
    bundleName: 'Core Pack',
    description: 'Quiz game',
    framework: 'vanilla',
    supportedTypes: ['multiple_choice'],
    installed: true,
    entryFile: 'src/main.js',
    files: [
      { path: 'src/main.js', content: 'console.log("hi");' },
      { path: 'src/styles.css', content: '.card { padding: 8px; }' },
    ],
  };
}

test('untouched draft and reordered identical files are clean', () => {
  const persisted = baseDraft();
  const reordered: GameProjectDraftSnapshot = {
    ...persisted,
    files: [...persisted.files].reverse().map((f) => ({ ...f })),
  };
  assert.equal(isGameProjectDraftDirty(persisted, persisted), false);
  assert.equal(isGameProjectDraftDirty(reordered, persisted), false);
  assert.equal(serializeGameProjectDraft(reordered), serializeGameProjectDraft(persisted));
  assert.equal(getDirtyFilePaths(reordered.files, persisted).size, 0);
});

test('file addition, deletion, rename, and content edits mark draft dirty', () => {
  const persisted = baseDraft();

  const added: GameProjectDraftSnapshot = {
    ...persisted,
    files: [...persisted.files, { path: 'src/helper.js', content: 'export const x = 1;' }],
  };
  assert.equal(isGameProjectDraftDirty(added, persisted), true);
  assert.deepEqual(Array.from(getDirtyFilePaths(added.files, persisted)), ['src/helper.js']);

  const deleted: GameProjectDraftSnapshot = {
    ...persisted,
    files: [persisted.files[0]],
  };
  assert.equal(isGameProjectDraftDirty(deleted, persisted), true);

  const renamed: GameProjectDraftSnapshot = {
    ...persisted,
    files: [
      persisted.files[0],
      { path: 'src/theme.css', content: persisted.files[1].content },
    ],
  };
  assert.equal(isGameProjectDraftDirty(renamed, persisted), true);
  assert.deepEqual(Array.from(getDirtyFilePaths(renamed.files, persisted)), ['src/theme.css']);

  const edited: GameProjectDraftSnapshot = {
    ...persisted,
    files: [
      { path: 'src/main.js', content: 'console.log("updated");' },
      persisted.files[1],
    ],
  };
  assert.equal(isGameProjectDraftDirty(edited, persisted), true);
  assert.deepEqual(Array.from(getDirtyFilePaths(edited.files, persisted)), ['src/main.js']);
});

test('metadata, entry file, framework, supported type, and installed flag changes mark draft dirty', () => {
  const persisted = baseDraft();

  assert.equal(isGameProjectDraftDirty({ ...persisted, name: 'Renamed' }, persisted), true);
  assert.equal(isGameProjectDraftDirty({ ...persisted, bundleName: 'Pack B' }, persisted), true);
  assert.equal(isGameProjectDraftDirty({ ...persisted, description: 'New desc' }, persisted), true);
  assert.equal(isGameProjectDraftDirty({ ...persisted, framework: 'react' }, persisted), true);
  assert.equal(isGameProjectDraftDirty({ ...persisted, supportedTypes: ['flashcard'] }, persisted), true);
  assert.equal(isGameProjectDraftDirty({ ...persisted, installed: false }, persisted), true);
  assert.equal(isGameProjectDraftDirty({ ...persisted, entryFile: 'src/alt.js' }, persisted), true);
  assert.equal(isGameProjectDraftDirty(persisted, null), true);
});

test('createDraftSnapshotFromModule preserves module identity and files, and save failure blocks transition', () => {
  const mod: GameModuleRecord = {
    id: 'gmod_saved',
    name: 'Saved Game',
    bundle_name: null,
    description: 'Desc',
    game_type: 'standard_study',
    framework: 'react',
    supported_types: ['ordering'],
    installed: false,
    is_builtin: false,
    source_code: 'export default function Game() {}',
    files: [{ path: 'src/Game.jsx', content: 'export default function Game() {}' }],
    entry_file: 'src/Game.jsx',
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  };
  const snap = createDraftSnapshotFromModule(mod);
  assert.equal(snap.projectId, 'gmod_saved');
  assert.equal(snap.bundleName, '');
  assert.deepEqual(snap.supportedTypes, ['ordering']);

  assert.equal(resolveGuardedTransitionDecision({ isDirty: true, choice: 'cancel' }), 'stay');
  assert.equal(
    resolveGuardedTransitionDecision({ isDirty: true, choice: 'save_and_continue', saveSucceeded: false }),
    'stay'
  );
  assert.equal(
    resolveGuardedTransitionDecision({ isDirty: true, choice: 'save_and_continue', saveSucceeded: true }),
    'proceed'
  );
  assert.equal(resolveGuardedTransitionDecision({ isDirty: true, choice: 'discard' }), 'proceed');
});

test('late import cannot replace a changed project, draft, or newer import request', () => {
  const started = { epoch: 1, request: 2, draft: serializeGameProjectDraft(baseDraft()) };
  assert.equal(isCurrentGameDraftOperation(started, { ...started }), true);
  assert.equal(isCurrentGameDraftOperation(started, { ...started, epoch: 2 }), false);
  assert.equal(isCurrentGameDraftOperation(started, { ...started, request: 3 }), false);
  assert.equal(isCurrentGameDraftOperation(started, { ...started, draft: serializeGameProjectDraft({ ...baseDraft(), name: 'Edited' }) }), false);
});

test('asset descriptor changes participate in dirty detection without serializing binary bytes',()=>{
  const clean=baseDraft();
  assert.equal(isGameProjectDraftDirty({...clean,assets:[]},clean),false);
  const asset={path:'texture.png',mediaType:'image/png' as const,byteLength:33,sha256:'a'.repeat(64)};
  const withAsset={...clean,assets:[asset]};
  assert.equal(isGameProjectDraftDirty(withAsset,clean),true);
  assert.equal(isGameProjectDraftDirty({...withAsset,assets:[{...asset,sha256:'b'.repeat(64)}]},withAsset),true);
  assert.equal(isGameProjectDraftDirty({...withAsset,assets:[{...asset}]},withAsset),false);
});

import {CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS} from './runtime/sessionCompatibility';

test('sessionRequirements participate in dirty detection and snapshot hydration for study_session', () => {
  const sessionMod: GameModuleRecord = {
    id: 'sess_1',
    name: 'Continuous Game',
    bundle_name: null,
    description: 'Continuous encounter',
    game_type: 'study_session',
    framework: 'vanilla',
    supported_types: ['multiple_choice'],
    installed: false,
    is_builtin: false,
    source_code: 'export function renderSession(){}',
    files: [{ path: 'src/main.js', content: 'export function renderSession(){}' }],
    entry_file: 'src/main.js',
    session_requirements: CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
    created_at: '2026-12-08T00:00:00Z',
    updated_at: '2026-12-08T00:00:00Z',
  };
  const snap = createDraftSnapshotFromModule(sessionMod);
  assert.deepEqual(snap.sessionRequirements, CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS);
  assert.equal(isGameProjectDraftDirty(snap, snap), false);
  assert.equal(isGameProjectDraftDirty({ ...snap, sessionRequirements: undefined }, snap), true);
});
