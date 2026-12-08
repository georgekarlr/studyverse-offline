import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createEmptyIdeProjectTree,
  getSharedIdeFilePolicy,
  mutateSharedIdeFileTree,
  validateProjectTreeForSaveOrRun,
  type SharedIdeCategoryId,
  type SharedIdeProjectAction,
  type SharedIdeProjectTree,
} from './sharedIdeProject';

function apply(
  tree: SharedIdeProjectTree,
  action: SharedIdeProjectAction,
  category: SharedIdeCategoryId
): SharedIdeProjectTree {
  const result = mutateSharedIdeFileTree(tree, action, getSharedIdeFilePolicy(category));
  if (!result.ok) throw new Error(result.error);
  return result.tree;
}

for (const category of ['standard_study', 'study_session'] as const) {
  test(`${category}: new projects start completely empty and fail save/run validation until populated`, () => {
    const policy = getSharedIdeFilePolicy(category);
    const empty = createEmptyIdeProjectTree('vanilla');
    assert.deepEqual(empty.files, []);
    assert.deepEqual(empty.folders, []);
    assert.deepEqual(empty.tabs, []);
    assert.equal(empty.active, '');
    assert.equal(empty.entryFile, '');

    const checkEmpty = validateProjectTreeForSaveOrRun(empty, policy);
    assert.equal(checkEmpty.ok, false);
  });

  test(`${category}: file and folder lifecycle handles empty folders, deleting the last file/folder, and deterministic next entry`, () => {
    const policy = getSharedIdeFilePolicy(category);
    let tree = createEmptyIdeProjectTree('vanilla');

    // Empty folder creation is allowed cleanly
    tree = apply(tree, { kind: 'createFolder', path: 'src/helpers' }, category);
    assert.ok(tree.folders.includes('src'));
    assert.ok(tree.folders.includes('src/helpers'));
    assert.equal(tree.files.length, 0);

    // Creating first entry script and backup helper
    const entryContent =
      category === 'study_session'
        ? 'export function renderSession(ctx) { ctx.ready(); }\n'
        : 'export function renderGame(ctx) {}\n';
    tree = apply(tree, { kind: 'create', path: 'src/main.js', content: entryContent }, category);
    tree = apply(tree, { kind: 'create', path: 'src/helpers/backup.js', content: 'export const ok = true;\n' }, category);
    assert.equal(tree.entryFile, 'src/main.js');
    assert.equal(tree.active, 'src/helpers/backup.js');
    assert.equal(validateProjectTreeForSaveOrRun(tree, policy).ok, true);

    // Deleting the entry file deterministically selects the remaining valid entry file
    tree = apply(tree, { kind: 'delete', path: 'src/main.js' }, category);
    assert.equal(tree.entryFile, 'src/helpers/backup.js');
    assert.equal(tree.tabs.includes('src/helpers/backup.js'), true);

    // Deleting the very last remaining file leaves an empty draft cleanly
    tree = apply(tree, { kind: 'delete', path: 'src/helpers/backup.js' }, category);
    assert.deepEqual(tree.files, []);
    assert.deepEqual(tree.tabs, []);
    assert.equal(tree.active, '');
    assert.equal(tree.entryFile, '');
    assert.equal(validateProjectTreeForSaveOrRun(tree, policy).ok, false);

    // Adding files back then deleting the parent folder leaves an empty draft cleanly
    tree = apply(tree, { kind: 'create', path: 'game/main.js', content: entryContent }, category);
    tree = apply(tree, { kind: 'deleteFolder', path: 'game' }, category);
    assert.deepEqual(tree.files, []);
    assert.equal(tree.entryFile, '');
  });

  test(`${category}: rejects traversal, case-insensitive duplicates, file/folder conflicts, and invalid entry changes`, () => {
    const policy = getSharedIdeFilePolicy(category);
    let tree = createEmptyIdeProjectTree('vanilla');
    tree = apply(tree, { kind: 'create', path: 'src/main.js', content: 'export const x = 1;\n' }, category);
    tree = apply(tree, { kind: 'create', path: 'src/data.json', content: '{}' }, category);

    assert.equal(
      mutateSharedIdeFileTree(tree, { kind: 'create', path: '../escape.js' }, policy).ok,
      false
    );
    assert.equal(
      mutateSharedIdeFileTree(tree, { kind: 'create', path: 'SRC/Main.js' }, policy).ok,
      false
    );
    assert.equal(
      mutateSharedIdeFileTree(tree, { kind: 'createFolder', path: 'src/main.js' }, policy).ok,
      false
    );
    assert.equal(
      mutateSharedIdeFileTree(tree, { kind: 'entry', path: 'src/data.json' }, policy).ok,
      false
    );
    assert.equal(
      mutateSharedIdeFileTree(tree, { kind: 'rename', path: 'src/main.js', next: 'src/main.css' }, policy).ok,
      false
    );
  });
}

test('standard_study allows HTML drops while study_session rejects unsupported HTML drops', () => {
  const stdRes = mutateSharedIdeFileTree(
    createEmptyIdeProjectTree('vanilla'),
    {
      kind: 'import',
      entries: [{ path: 'index.html', content: '<!doctype html><html><body>Hi</body></html>', isDir: false }],
    },
    getSharedIdeFilePolicy('standard_study')
  );
  assert.equal(stdRes.ok, true);
  if (stdRes.ok) {
    assert.equal(stdRes.tree.entryFile, 'index.html');
    assert.equal(stdRes.tree.files.length, 1);
  }

  const sessRes = mutateSharedIdeFileTree(
    createEmptyIdeProjectTree('vanilla'),
    {
      kind: 'import',
      entries: [{ path: 'index.html', content: '<!doctype html><html></html>', isDir: false }],
    },
    getSharedIdeFilePolicy('study_session')
  );
  assert.equal(sessRes.ok, false);
});

for (const category of ['standard_study','study_session'] as const) {
  test(category+' shared save/run permits one bundled local engine but rejects mixed and remote imports',()=>{
    const policy=getSharedIdeFilePolicy(category);
    const tree=(imports:string)=>({framework:'vanilla' as const,entryFile:'src/main.js',files:[{path:'src/main.js',content:imports+'\nexport function renderSession(ctx){}'}]});
    assert.equal(validateProjectTreeForSaveOrRun(tree("import * as THREE from 'three';"),policy).ok,true);
    assert.equal(validateProjectTreeForSaveOrRun(tree("import * as BABYLON from '@babylonjs/core';"),policy).ok,true);
    assert.equal(validateProjectTreeForSaveOrRun(tree("import * as THREE from 'three';\nimport * as BABYLON from '@babylonjs/core';"),policy).ok,false);
    assert.equal(validateProjectTreeForSaveOrRun(tree("import * as other from 'unbundled-engine';"),policy).ok,false);
    assert.equal(validateProjectTreeForSaveOrRun({...tree("import * as THREE from 'three';"),framework:'react'},policy).ok,false);
  });
}
