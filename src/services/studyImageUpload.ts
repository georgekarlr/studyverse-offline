import { z } from 'zod';
import { checkStudyImage, imageParts, MAX_SET_IMAGES, MAX_SET_IMAGE_BYTES, verifyDecode } from '../engine/studyImages';
import type { StudyRepository } from '../persistence/repository';
import type { StudyIllustration } from '../types/study';
import { encryptedStorage } from '../security/encryptedStorage';
import { studyCloudRequest } from './studyCloudApi';
import type { CloudItem } from './studyCloudModel';

const uuid = z.string().uuid();
const receipt = z.object({ study_set_id: uuid, asset_id: uuid, upload_status: z.literal('ready') });
const cache = z.record(z.string(), uuid);

// Only rewrite the parsed wire copy. Local snapshots and undo history must keep
// their device IDs even when the same set is saved as a second publication.
export async function uploadStudyImages(
  repo: StudyRepository, owner: string, localId: string, cloudId: string,
  items: CloudItem[], current: { content: object }[], signal: AbortSignal,
  progress: (message: string) => void, revision?: { base: number; version: number },
) {
  const refs = new Map<string, { first: number; parts: StudyIllustration[] }>();
  items.forEach(({content}, i) => {
    for (const part of imageParts(content)) {
      const id = part.image_asset_id;
      if (!id) continue;
      if (!refs.has(id)) refs.set(id, { first: i + 1, parts: [] });
      refs.get(id)!.parts.push(part);
    }
  });
  if (!refs.size) return;
  if (refs.size > MAX_SET_IMAGES) throw new Error('Choose up to 100 different images.');
  const remote = new Set(current.flatMap(row => imageParts(row.content)
    .flatMap(part => part.image_asset_id ? [part.image_asset_id] : [])));
  const key = 'study-image-receipts:v1:' + owner + ':' + cloudId;
  const saved = await encryptedStorage.getItem(key).catch(() => null);
  let previous: Record<string, string> = {};
  try { if (saved) previous = cache.parse(JSON.parse(saved)); } catch { /* Server deduplicates on retry. */ }
  const next: Record<string, string> = {};
  const path = '/v1/study-sets/' + uuid.parse(cloudId) + '/files/offline-image' +
    (revision ? '?base=' + revision.base + '&version=' + revision.version : '');
  let total = 0, index = 0;
  for (const [id, { first, parts }] of refs) {
    signal.throwIfAborted();
    progress('Preparing image ' + (++index) + ' of ' + refs.size + '…');
    try {
      const image = repo.getStudyImage(localId, id);
      checkStudyImage(image);
      total += image.bytes.length;
      if (total > MAX_SET_IMAGE_BYTES) throw new Error('Choose up to 80 MiB of images per set.');
      const blob = new Blob([image.bytes.slice()], { type: image.mime });
      const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
      const fingerprint = Array.from(new Uint8Array(hash), v => v.toString(16).padStart(2, '0')).join('');
      // Imported linked updates can retain references already in this exact remote draft.
      let mapped = next[fingerprint] || (remote.has(previous[fingerprint]) ? previous[fingerprint] : undefined);
      if (!mapped && remote.has(id) && parts.every(part => !part.image_local)) mapped = id;
      if (!mapped) {
        progress('Uploading image ' + index + ' of ' + refs.size + '…');
        await verifyDecode(blob);
        const result = receipt.parse(await studyCloudRequest(owner, path, signal, 'POST', blob));
        if (result.study_set_id !== cloudId) throw new Error('Unable to confirm the destination. Retry the save.');
        mapped = result.asset_id;
      }
      next[fingerprint] = mapped;
      for (const part of parts) {
        delete part.image_local;
        part.image_asset_id = mapped;
      }
    } catch (error) {
      signal.throwIfAborted();
      const reason = error instanceof Error && error.name === 'Error' ? error.message
        : 'Could not confirm the upload. Check your connection and retry the same save.';
      throw new Error('Item ' + first + ' · ' + reason);
    }
  }
  signal.throwIfAborted();
  await encryptedStorage.setItem(key, JSON.stringify(next)).catch(() => {});
}
