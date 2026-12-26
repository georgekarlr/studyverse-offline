import type { PackedStudyImage, StudyImage, StudyIllustration, CanonicalStudyItem } from '../types/study';

export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_SET_IMAGE_BYTES = 80 * 1024 * 1024;
export const MAX_SET_IMAGES = 100;

export function checkStudyImage(image: StudyImage) {
  const { bytes, mime } = image;
  const starts = (signature: number[], offset = 0) => signature.every((byte, i) => bytes[i + offset] === byte);
  const valid = mime === 'image/png' ? starts([137,80,78,71,13,10,26,10])
    : mime === 'image/jpeg' ? starts([255,216,255])
    : mime === 'image/webp' && starts([82,73,70,70]) && starts([87,69,66,80], 8);
  if (!valid || bytes.length > MAX_IMAGE_BYTES) throw new Error('Invalid or oversized study image.');
}

export function packImage({ id, mime, bytes }: StudyImage): PackedStudyImage {
  let base64 = '';
  // Encode independently padded chunks only on three-byte boundaries.
  for (let i = 0; i < bytes.length; i += 24576) {
    base64 += btoa(String.fromCharCode(...bytes.subarray(i, i + 24576)));
  }
  return { id, mime, base64 };
}

export function unpackImage({ id, mime, base64 }: PackedStudyImage): StudyImage {
  if (base64.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4) throw new Error('Study image exceeds 25 MiB.');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  const image = { id, mime, bytes };
  checkStudyImage(image);
  return image;
}

// Keep one inventory for online imports, local copies, revisions and exports.
export function imageParts(content: object): StudyIllustration[] {
  const parts: StudyIllustration[] = [content as StudyIllustration];
  if ('back_image' in content && content.back_image) parts.push(content.back_image as StudyIllustration);
  for (const name of ['options', 'left', 'right', 'choices'] as const) {
    const rows = (content as Record<string, unknown>)[name];
    if (Array.isArray(rows)) parts.push(...rows);
  }
  return parts;
}

export function needsVisualPlayer(item: CanonicalStudyItem): boolean {
  const c = item.content;
  return imageParts(c).slice(1).some(part => part.image_asset_id) ||
    Boolean(c.image_asset_id && (c.image_local || 'front' in c ||
      ('question' in c && !c.question.trim()) || ('prompt' in c && !c.prompt.trim())));
}

// Stable across a shuffle. Never number pictures in the author's correct order.
export function visualLabel<T extends StudyIllustration & { text?: string; label?: string }>(
  part: T, group: readonly T[],
): string {
  const text = part.text ?? part.label ?? '';
  if (text.trim() || !part.image_asset_id) return text;
  const ids = [...new Set(group.flatMap(row => row.image_asset_id ? [row.image_asset_id] : []))].sort();
  return 'Image ' + (ids.indexOf(part.image_asset_id) + 1);
}

export async function verifyDecode(blob: Blob) {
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
