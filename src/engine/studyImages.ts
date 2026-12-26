import type { PackedStudyImage, StudyImage } from '../types/study';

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
