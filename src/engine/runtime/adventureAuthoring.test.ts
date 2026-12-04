import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIVE_STUDY_ITEM_TYPES, type StudyItemType } from '../../types/study';
import { validateProjectFiles } from '../multiFileBundler';
import { ADVENTURE_FRAMEWORKS } from './adventureFrameworkPolicy';
import {
  createAdventureSampleQueue,
  createAdventureStarter,
  validateAdventureSupportedTypes,
} from './adventureAuthoring';
import { mutateAdventureFileTree } from './adventureProjectFiles';

test('adventure supported types require one or more distinct active types', () => {
  assert.deepEqual(
    validateAdventureSupportedTypes(['ordering', 'flashcard']),
    ['flashcard', 'ordering']
  );
  assert.deepEqual(
    validateAdventureSupportedTypes([...ACTIVE_STUDY_ITEM_TYPES]),
    [...ACTIVE_STUDY_ITEM_TYPES]
  );

  for (const bad of [[], ['flashcard', 'flashcard'], ['math_numeric'], 'flashcard']) {
    assert.throws(() => validateAdventureSupportedTypes(bad));
  }
});

test('adventure starters for all 4 frameworks compile cleanly with zero diagnostics', () => {
  for (const fw of ADVENTURE_FRAMEWORKS) {
    const starter = createAdventureStarter([...ACTIVE_STUDY_ITEM_TYPES], fw.id);
    assert.equal(starter.stateVersion, 1);
    assert.ok(starter.files.some((f) => f.path === starter.entryFile));
    const diags = validateProjectFiles(fw.id, starter.files, starter.entryFile, false, false);
    assert.deepEqual(
      diags.filter((d) => d.severity === 'error'),
      [],
      `Expected no errors for framework ${fw.id}`
    );
  }
});

test('createAdventureSampleQueue returns public-compatible sample items for every active type', () => {
  const queue = createAdventureSampleQueue([...ACTIVE_STUDY_ITEM_TYPES]);
  assert.equal(queue.length, ACTIVE_STUDY_ITEM_TYPES.length);
  const seenTypes = new Set<StudyItemType>(queue.map((q) => q.item.item_type));
  assert.equal(seenTypes.size, ACTIVE_STUDY_ITEM_TYPES.length);
  for (const q of queue) {
    assert.equal(q.included, true);
    assert.equal(q.item.item_type, q.item.data.item_type);
  }
});

test('mutateAdventureFileTree enforces adventure paths and entry script invariants', () => {
  const starter = createAdventureStarter(['multiple_choice'], 'vanilla');
  const tree = {
    framework: 'vanilla' as const,
    files: starter.files,
    folders: [],
    tabs: starter.files.map((f) => f.path),
    active: starter.entryFile,
    entryFile: starter.entryFile,
  };

  const created = mutateAdventureFileTree(tree, { kind: 'create', path: 'src/quests.js' });
  assert.equal(created.ok, true);
  if (created.ok) {
    assert.ok(created.tree.files.some((f) => f.path === 'src/quests.js'));
    assert.equal(created.tree.active, 'src/quests.js');
  }

  const badExt = mutateAdventureFileTree(tree, { kind: 'create', path: 'src/hack.html' });
  assert.equal(badExt.ok, false);

  const traversal = mutateAdventureFileTree(tree, { kind: 'create', path: '../escape.js' });
  assert.equal(traversal.ok, false);

  const deleteEntry = mutateAdventureFileTree(tree, { kind: 'delete', path: starter.entryFile });
  assert.equal(deleteEntry.ok, false);
});
