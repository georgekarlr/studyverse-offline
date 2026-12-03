import type { CanonicalStudyItem, StudyItemRecord } from '../types/study';

export interface EditableStudyItem {
  localKey: string;
  id?: string;
  data: CanonicalStudyItem;
}

export interface EditorSnapshotState {
  title: string;
  description: string;
  subject: string;
  tagsInput: string;
  items: EditableStudyItem[];
}

export function serializeEditorSnapshot(snap: EditorSnapshotState): string {
  return JSON.stringify({
    title: snap.title,
    description: snap.description,
    subject: snap.subject,
    tagsInput: snap.tagsInput,
    items: snap.items.map((it) => it.data),
  });
}

export function hasEditorSnapshotChanged(
  snap: EditorSnapshotState,
  lastSavedSignature: string
): boolean {
  return serializeEditorSnapshot(snap) !== lastSavedSignature;
}

export function syncSavedItemIds(
  currentItems: EditableStudyItem[],
  savedItems: Pick<StudyItemRecord, 'id'>[]
): EditableStudyItem[] {
  let changed = false;
  const next = currentItems.map((it, idx) => {
    const resolvedId = savedItems[idx]?.id ?? it.id;
    if (resolvedId !== it.id) {
      changed = true;
      return { ...it, id: resolvedId };
    }
    return it;
  });
  return changed ? next : currentItems;
}
