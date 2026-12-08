import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTIVE_STUDY_ITEM_TYPES, type GameModuleRecord } from '../../types/study';
import { createIndependentStarter, validateIndependentSupportedTypes } from './independentAuthoring';
import { INDEPENDENT_FRAMEWORKS } from './independentFrameworkPolicy';
import { mutateIndependentFileTree } from './independentProjectFiles';

test('validateIndependentSupportedTypes enforces empty study item support strictly', () => {
  assert.deepEqual(validateIndependentSupportedTypes([]), []);
  assert.throws(() => validateIndependentSupportedTypes(['multiple_choice']), /cannot declare supported study item types/i);
  assert.throws(() => validateIndependentSupportedTypes(ACTIVE_STUDY_ITEM_TYPES), /cannot declare supported study item types/i);
  assert.throws(() => validateIndependentSupportedTypes(null), /cannot declare supported study item types/i);
});

test('all four independent starters stay study-free and avoid study imports', () => {
  for (const fw of INDEPENDENT_FRAMEWORKS) {
    const starter = createIndependentStarter(fw.id);
    assert.equal(starter.stateVersion, 1);
    assert.ok(starter.files.some((f) => f.path === starter.entryFile));
    for (const file of starter.files) {
      assert.equal(/study_set|studyItem|answer_key|requestActivity|acknowledgeReceipt/i.test(file.content), false);
    }
  }
});

test('mutateIndependentFileTree handles valid mutations and blocks invalid extensions or deleting entry', () => {
  const starter = createIndependentStarter('vanilla');
  const tree = {
    framework: 'vanilla' as const,
    files: starter.files,
    folders: [],
    tabs: [starter.entryFile],
    active: starter.entryFile,
    entryFile: starter.entryFile,
  };

  const created = mutateIndependentFileTree(tree, { kind: 'create', path: 'src/helpers.js' });
  assert.equal(created.ok, true);
  if (created.ok) {
    assert.ok(created.tree.files.some((f) => f.path === 'src/helpers.js'));
  }

  const badExt = mutateIndependentFileTree(tree, { kind: 'create', path: 'src/bad.html' });
  assert.equal(badExt.ok, false);

  const delEntry = mutateIndependentFileTree(tree, { kind: 'delete', path: starter.entryFile });
  assert.equal(delEntry.ok, false);
});
