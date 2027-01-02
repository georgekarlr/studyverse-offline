import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitLocalProjectEntries } from '../../localProjectImport';

test('mixed game folder keeps source and binary paths together at the project root', () => {
  const root = 'sample-game-3d/';
  const file = new File([new Uint8Array([1, 2])], 'layout.bin');
  const result = splitLocalProjectEntries([
    { path: root.slice(0, -1), isDir: true, content: '' },
    { path: root + 'studyverse.game.json', isDir: false, content: '{"entry_file":"src/main.js"}' },
    { path: root + 'src/main.js', isDir: false, content: 'export function renderGame() {}' },
    { path: root + 'src/styles.css', isDir: false, content: 'body {}' },
    { path: root + 'assets/layout.bin', isDir: false, content: '', file },
  ]);
  assert.equal(result.declaredEntry, 'src/main.js');
  assert.deepEqual(result.textEntries.map(e => e.path), ['studyverse.game.json', 'src/main.js', 'src/styles.css']);
  assert.deepEqual(result.resourceItems, [{ path: 'assets/layout.bin', file }]);
});

test('loose imports keep their original paths', () => {
  const entries = [{ path: 'src/main.js', isDir: false, content: '' }];
  assert.deepEqual(splitLocalProjectEntries(entries).textEntries, entries);
});
