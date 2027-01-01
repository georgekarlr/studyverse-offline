// Inspect the private snapshots returned by the shared byte preparation
// or backup decoder. Encoded strings are only needed for delivery.
import { inspectStaticPng, decodeStaticPng } from './staticPngDecode.js';
import { stageSessionGlb } from './sessionGlbDecode.js';

export const SESSION_ASSET_LIMITS = Object.freeze({
  assets: Object.freeze({ maxFiles: 4, maxFileBytes: 1024 * 1024, maxTotalBytes: 1536 * 1024 }),
  maxDimension: 1024,
  maxTotalPixels: 2 * 1024 * 1024,
  maxModelScalars: 500000,
  maxTriangles: 200000,
  maxEncodedBytes: 2100000,
});

async function decodeGlbRasterViaDefault(slice, mimeType, decodePng) {
  if (mimeType === 'image/png') {
    return await decodePng(slice);
  }
  if (typeof createImageBitmap === 'function' && typeof Blob === 'function') {
    let bitmap = null;
    try {
      const blob = new Blob([slice], { type: mimeType });
      bitmap = await createImageBitmap(blob);
      return { width: bitmap.width, height: bitmap.height };
    } finally {
      try {
        bitmap?.close?.();
      } catch {}
    }
  }
  return null;
}

export async function inspectSessionAssetBytes(assets, decodePng = decodeStaticPng) {
  const limits = SESSION_ASSET_LIMITS;
  if (!Array.isArray(assets) || assets.length > limits.assets.maxFiles) {
    throw Error('Invalid Session asset count.');
  }
  let bytes = 0;
  let encoded = 0;
  let pixels = 0;
  let scalars = 0;
  let triangles = 0;
  const candidates = [];

  const decodeImage = decodePng === decodeStaticPng ? undefined
    : (slice, mimeType) => decodeGlbRasterViaDefault(slice, mimeType, decodePng);

  // Check every aggregate budget before starting the first raster decode.
  for (const { descriptor: entry, bytes: raw } of assets) {
    if (!(raw instanceof Uint8Array) || !raw.length || raw.length !== entry.byteLength ||
        raw.length > limits.assets.maxFileBytes || raw.length > limits.assets.maxTotalBytes - bytes) {
      throw Error('Invalid Session asset byte budget.');
    }
    bytes += raw.length;
    encoded += 4 * Math.ceil(raw.length / 3);
    if (encoded > limits.maxEncodedBytes) throw Error('Encoded Session asset budget exceeded.');
    if (entry.mediaType === 'image/png') {
      const size = inspectStaticPng(raw);
      if (
        size.width > limits.maxDimension ||
        size.height > limits.maxDimension ||
        size.width > Math.floor((limits.maxTotalPixels - pixels) / size.height)
      ) {
        throw Error('PNG decoded pixel budget exceeded.');
      }
      pixels += size.width * size.height;
      candidates.push({ raw, metadata: { kind: 'png', ...size } });
    } else if (entry.mediaType === 'model/gltf-binary') {
      const { summary: model, verifyImages } = stageSessionGlb(raw, { sha256: entry.sha256, decodeImage });
      // Embedded images share the existing legacy aggregate pixel budget.
      pixels += (model.decodedImageBytes ?? 0) / 4;
      if (pixels > limits.maxTotalPixels) throw Error('Aggregate embedded texture pixel budget exceeded.');
      scalars += model.decodedScalars;
      triangles += model.sceneTriangles;
      if (scalars > limits.maxModelScalars || triangles > limits.maxTriangles) {
        throw Error('Aggregate model budget exceeded.');
      }
      candidates.push({ verifyImages, metadata: { kind: 'glb', ...model } });
    } else {
      throw Error('Only static PNG and self-contained GLB candidates are supported.');
    }
  }

  for (const candidate of candidates) {
    if ('raw' in candidate) {
      const { raw, metadata } = candidate;
      // A custom decoder must not be able to mutate a verified draft.
      const size = await decodePng(decodePng === decodeStaticPng ? raw : raw.slice());
      if (size.width !== metadata.width || size.height !== metadata.height) {
        throw Error('PNG decoded dimensions do not match header.');
      }
    } else if (candidate.metadata.images) {
      await candidate.verifyImages();
    }
  }
  return Object.freeze(candidates.map(({ metadata }) => Object.freeze(metadata)));
}
