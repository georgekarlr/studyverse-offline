import test from 'node:test';
import assert from 'node:assert/strict';
import { CANONICAL_SEED_FIXTURE } from '../data/seedStudySet';
import {
  hasEditorSnapshotChanged,
  serializeEditorSnapshot,
  syncSavedItemIds,
  type EditorSnapshotState,
} from './editorSnapshot';

function makeSnapshot(): EditorSnapshotState {
  return {
    title: 'Biology Set',
    description: 'Notes',
    subject: 'Science',
    tagsInput: 'bio, cells',
    items: [
      {
        localKey: 'item_1',
        id: 'item_1',
        data: CANONICAL_SEED_FIXTURE.items[0],
      },
    ],
  };
}

test('hasEditorSnapshotChanged stays false when snapshot is untouched or only IDs sync', () => {
  const initial = makeSnapshot();
  const sig = serializeEditorSnapshot(initial);

  // Recreated object with identical fields must NOT count as changed
  const cloned = makeSnapshot();
  assert.equal(hasEditorSnapshotChanged(cloned, sig), false);

  // Syncing a newly assigned DB id does not change content signature
  const unsavedItemSnap: EditorSnapshotState = {
    ...initial,
    items: [{ localKey: 'temp_1', data: initial.items[0].data }],
  };
  const unsavedSig = serializeEditorSnapshot(unsavedItemSnap);
  const syncedItems = syncSavedItemIds(unsavedItemSnap.items, [{ id: 'db_item_1' }]);
  assert.equal(syncedItems[0].id, 'db_item_1');
  assert.equal(
    hasEditorSnapshotChanged({ ...unsavedItemSnap, items: syncedItems }, unsavedSig),
    false
  );
});

test('syncSavedItemIds returns exact same array reference when IDs already match', () => {
  const initial = makeSnapshot();
  const synced = syncSavedItemIds(initial.items, [{ id: 'item_1' }]);
  assert.equal(synced, initial.items);
});

test('hasEditorSnapshotChanged detects actual content edits', () => {
  const initial = makeSnapshot();
  const sig = serializeEditorSnapshot(initial);
  const edited: EditorSnapshotState = {
    ...initial,
    title: 'Biology Set Updated',
  };
  assert.equal(hasEditorSnapshotChanged(edited, sig), true);
});
