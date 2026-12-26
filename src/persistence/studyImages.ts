import type { Database } from 'sql.js';
import type { FullLibraryBackup, StudyImage } from '../types/study';
import { imageParts, checkStudyImage, MAX_SET_IMAGES, MAX_SET_IMAGE_BYTES, packImage, unpackImage } from '../engine/studyImages';

// All reads are scoped to the current account database and the requested local set.
export function readImage(db: Database, set: string, id: string): StudyImage {
  const result = db.exec('SELECT mime, bytes FROM study_images WHERE study_set_id=? AND asset_id=?', [set, id]);
  const row = result[0]?.values[0];
  if (!row || !(row[1] instanceof Uint8Array)) throw new Error('Study image missing. Get the online set again.');
  return { id, mime: row[0] as StudyImage['mime'], bytes: row[1] };
}

type WithContent = { content: object };
export function referencedImages(items: readonly WithContent[]): string[] {
  const ids = new Set<string>();
  for (const { content } of items) {
    for (const part of imageParts(content)) {
      if (part.image_asset_id) ids.add(part.image_asset_id);
    }
  }
  return [...ids];
}

export function storeImages(db: Database, set: string, items: readonly WithContent[], images: StudyImage[] = []) {
  const required = new Set(referencedImages(items));
  if (images.length > MAX_SET_IMAGES) throw new Error('Too many images in this set.');
  for (const image of images) {
    checkStudyImage(image);
    db.run('INSERT INTO study_images(study_set_id, asset_id, mime, bytes) VALUES (?, ?, ?, ?)',
      [set, image.id, image.mime, image.bytes]);
  }
  if (!required.size && !images.length) return;
  let total = 0, count = 0;
  const rows = db.exec('SELECT asset_id, length(bytes) FROM study_images WHERE study_set_id=?', [set]);
  for (const [id, length] of rows[0]?.values ?? []) {
    required.delete(String(id));
    total += Number(length);
    count++;
  }
  if (required.size) throw new Error('Study image missing. Download the set with Get Online Sets or import a copy with embedded images.');
  if (count > MAX_SET_IMAGES || total > MAX_SET_IMAGE_BYTES) throw new Error('This set exceeds the offline image limit.');
}

export function backupImages(db: Database) {
  const packed: NonNullable<FullLibraryBackup['study_images']> = [];
  const rows = db.exec('SELECT study_set_id, asset_id FROM study_images ORDER BY study_set_id, asset_id');
  for (const [set,id] of rows[0]?.values ?? []) {
    packed.push({ study_set_id: String(set), ...packImage(readImage(db, String(set), String(id))) });
  }
  return packed;
}

export function restoreImages(db: Database, backup: FullLibraryBackup) {
  const bySet = new Map<string, WithContent[]>();
  for (const item of backup.study_items) {
    if (!bySet.has(item.study_set_id)) bySet.set(item.study_set_id, []);
    bySet.get(item.study_set_id)!.push(item.data);
  }
  const images = new Map<string, NonNullable<FullLibraryBackup['study_images']>>();
  for (const entry of backup.study_images ?? []) {
    if (!images.has(entry.study_set_id)) images.set(entry.study_set_id, []);
    images.get(entry.study_set_id)!.push(entry);
  }
  for (const set of backup.study_sets) {
    storeImages(db, set.id, bySet.get(set.id) ?? [], images.get(set.id)?.map(unpackImage));
    images.delete(set.id);
  }
  if (images.size) throw new Error('An image has no matching study set in this backup.');
}
