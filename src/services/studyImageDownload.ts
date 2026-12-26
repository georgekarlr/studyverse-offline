import type { CanonicalStudyItem, StudyImage } from '../types/study';
import { checkStudyImage, MAX_IMAGE_BYTES, MAX_SET_IMAGES, MAX_SET_IMAGE_BYTES } from '../engine/studyImages';
import { liveToken } from './billingService';

async function verifyDecode(blob: Blob) {
  try {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(blob);
      bitmap.close();
      return;
    }
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    throw new Error('This device could not open the image. Check the original image online.');
  }
}

async function download(owner: string, set: string, asset: string, remaining: number, signal: AbortSignal) {
  const token = await liveToken(owner);
  const response = await fetch('/api/study-image?' + new URLSearchParams({ set, asset }), {
    headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', redirect: 'error', credentials: 'omit',
    signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
  });
  if (response.status === 401) throw new Error('Sign in again to download the image.');
  if (response.status === 429) throw new Error('Wait a moment and try downloading again.');
  if (response.status === 413) throw new Error('The image exceeds the 25 MiB limit.');
  if (!response.ok || !response.body) throw new Error('Image unavailable. Check your access and retry while connected.');
  const mime = response.headers.get('Content-Type');
  if (mime !== 'image/png' && mime !== 'image/jpeg' && mime !== 'image/webp') throw new Error('Unexpected image format.');
  const declared = response.headers.get('X-Image-Length');
  const size = declared ? Number(declared) : Math.min(MAX_IMAGE_BYTES, remaining);
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_IMAGE_BYTES || size > remaining) {
    await response.body.cancel();
    throw new Error('Use images up to 25 MiB each and 80 MiB per set.');
  }
  const reader = response.body.getReader();
  const buffer = new Uint8Array(size);
  let offset = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (offset + value.byteLength > size) throw new Error('The image size changed. Retry the download.');
      buffer.set(value, offset);
      offset += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  if (!offset || (declared && offset !== size)) throw new Error('Incomplete image. Retry the download.');
  const bytes = offset === size ? buffer : buffer.slice(0, offset);
  const image: StudyImage = { id: asset, mime, bytes };
  checkStudyImage(image);
  await verifyDecode(new Blob([bytes], { type: mime }));
  return image;
}

export async function downloadStudyImages(owner: string, setId: string, items: CanonicalStudyItem[],
  signal: AbortSignal, progress?: (done: number, total: number) => void): Promise<StudyImage[]> {
  const references = new Map<string, number>();
  items.forEach(({ content }, index) => {
    if (content.image_asset_id && !references.has(content.image_asset_id)) references.set(content.image_asset_id, index + 1);
  });
  if (references.size > MAX_SET_IMAGES) throw new Error('This set has more than 100 different images.');
  const images: StudyImage[] = [];
  let remaining = MAX_SET_IMAGE_BYTES;
  for (const [asset, position] of references) {
    signal.throwIfAborted();
    progress?.(images.length, references.size);
    try {
      const image = await download(owner, setId, asset, remaining, signal);
      remaining -= image.bytes.length;
      images.push(image);
    } catch (error) {
      signal.throwIfAborted();
      const reason = error instanceof Error && error.name === 'Error' ? error.message : 'Could not load the image. Reconnect and try again.';
      throw new Error('Item ' + position + ' · ' + reason);
    }
  }
  if (images.length) await liveToken(owner);
  signal.throwIfAborted();
  return images;
}
