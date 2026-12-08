import test from 'node:test';
import assert from 'node:assert/strict';
import { mutateSessionFileTree, type SessionFileTree, type SessionFileAction } from './sessionProjectFiles';

const initial: SessionFileTree = {
  framework: 'vanilla',
  files: [{ path: 'src/main.js', content: 'export function renderSession(){}' }],
  entryFile: 'src/main.js',
  tabs: ['src/main.js'],
  active: 'src/main.js',
  folders: [],
};

function apply(tree: SessionFileTree, action: SessionFileAction) {
  const result = mutateSessionFileTree(tree, action);
  if (!result.ok) throw Error(result.error);
  return result.tree;
}

test('session draft tree moves tabs and entry with folder rename, cleans empty folder deletions, and rejects conflicts', () => {
  let tree = apply(initial, { kind: 'createFolder', path: 'src/helpers' });
  tree = apply(tree, { kind: 'create', path: 'src/helpers/util.js' });
  tree = apply(tree, { kind: 'duplicate', path: 'src/helpers/util.js' });
  tree = apply(tree, { kind: 'renameFolder', path: 'src', next: 'game' });
  assert.equal(tree.entryFile, 'game/main.js');
  assert.equal(tree.active, 'game/helpers/util.copy.js');

  const emptied = apply(tree, { kind: 'deleteFolder', path: 'game' });
  assert.deepEqual(emptied.files, []);
  assert.equal(emptied.entryFile, '');
  assert.deepEqual(emptied.tabs, []);
  assert.equal(emptied.active, '');

  assert.equal(mutateSessionFileTree(tree, { kind: 'create', path: 'GAME/main.js' }).ok, false);
  assert.equal(mutateSessionFileTree(tree, { kind: 'create', path: 'game/main.js/child.js' }).ok, false);
  assert.equal(mutateSessionFileTree(tree, { kind: 'create', path: 'game/view.jsx' }).ok, false);
  assert.equal(mutateSessionFileTree(tree, { kind: 'rename', path: 'game/main.js', next: 'game/main.css' }).ok, false);
  assert.equal(
    mutateSessionFileTree(tree, { kind: 'import', entries: [{ path: 'game/main.js', content: 'bad', isDir: false }] }).ok,
    false
  );

  tree = apply(tree, { kind: 'delete', path: 'game/helpers/util.copy.js' });
  assert.equal(tree.files.length, 2);
  assert.equal(initial.files.length, 1);
});

test('React accepts JSX; imports are atomic and keep entry identity', () => {
  const tree = apply(
    { ...initial, framework: 'react' },
    {
      kind: 'import',
      entries: [
        { path: 'src/View.jsx', content: 'export const View=()=>null', isDir: false },
        { path: 'src/data.json', content: '{}', isDir: false },
      ],
    }
  );
  assert.equal(tree.entryFile, initial.entryFile);
  assert.equal(tree.files.length, 3);
  assert.equal(
    mutateSessionFileTree(tree, {
      kind: 'import',
      entries: [
        { path: 'src/new.js', content: '', isDir: false },
        { path: 'src/data.json', content: 'bad', isDir: false },
      ],
    }).ok,
    false
  );
  assert.equal(tree.files.length, 3);
});
