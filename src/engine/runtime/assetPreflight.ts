import type { AssetLayout } from './assets/assetLayout';
// Candidate binary assets for the first P05 storage experiments.
// Header checks are preflight only, not a substitute for full decoder/model
// validation. Do not expose these types to import or runtime until verified.
export type CandidateAssetMediaType = 'image/png' | 'image/jpeg' | 'image/webp' | 'model/gltf-binary';

export interface AssetBudget {
  readonly maxFiles: number;
  readonly maxFileBytes: number;
  readonly maxTotalBytes: number;
}

export interface CandidateAssetInput {
  readonly path: string;
  readonly bytes: Uint8Array;
}

export interface PreparedCandidateAsset extends AssetLayout {
  readonly descriptor: CandidateAssetDescriptor;
  readonly bytes: Uint8Array;
}

export interface CandidateAssetDescriptor {
  readonly path: string;
  readonly mediaType: CandidateAssetMediaType;
  readonly byteLength: number;
  readonly sha256: string;
}

const MEDIA_BY_EXTENSION: Readonly<Record<string, CandidateAssetMediaType>> = Object.freeze({
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  glb: 'model/gltf-binary',
});

/** Reject ambiguous paths, rather than normalize them into another file. */
export function validateAssetPath(raw: string): string {
  const path = raw.normalize('NFC');
  if (!path || path.length > 240 ||
      /[\\:%?#\u0000-\u001f\u007f]/u.test(path) ||
      path.split('/').some((part) => !part || part === '.' || part === '..' || part !== part.trim())) {
    throw new Error('Invalid project-relative asset path.');
  }
  return path;
}

function startsWithBytes(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  return bytes.length >= offset + signature.length &&
    signature.every((value, index) => bytes[offset + index] === value);
}

function matchesHeader(bytes: Uint8Array, type: CandidateAssetMediaType): boolean {
  switch (type) {
    case 'image/png':
      return bytes.length >= 33 &&
        startsWithBytes(bytes, [137, 80, 78, 71, 13, 10, 26, 10]) &&
        startsWithBytes(bytes, [0, 0, 0, 13, 73, 72, 68, 82], 8);
    case 'image/jpeg':
      return bytes.length >= 4 && startsWithBytes(bytes, [255, 216, 255]);
    case 'image/webp': {
      if (bytes.length < 20 || !startsWithBytes(bytes, [82, 73, 70, 70]) ||
          !startsWithBytes(bytes, [87, 69, 66, 80], 8)) return false;
      return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, true) + 8 === bytes.byteLength;
    }
    case 'model/gltf-binary': {
      if (bytes.length < 20 || !startsWithBytes(bytes, [103, 108, 84, 70])) return false;
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const jsonLength = view.getUint32(12, true);
      return view.getUint32(4, true) === 2 && view.getUint32(8, true) === bytes.byteLength &&
        jsonLength > 0 && jsonLength % 4 === 0 && jsonLength <= bytes.byteLength - 20 &&
        view.getUint32(16, true) === 0x4e4f534a;
    }
  }
}

export function assertAssetBudget(budget: AssetBudget): void {
  if (![budget.maxFiles, budget.maxFileBytes, budget.maxTotalBytes].every(
    (value) => Number.isSafeInteger(value) && value > 0
  ) || budget.maxFileBytes > budget.maxTotalBytes) {
    throw new Error('Invalid asset budget.');
  }
}

/**
 * Check paths, counts, bytes and candidate headers before hashing anything.
 * Limits must be supplied explicitly by the caller; no production quota has
 * been chosen. This does not decode media, allocate GPU resources or persist.
 */
export async function prepareCandidateAssetBytes(
  inputs: readonly CandidateAssetInput[],
  textPaths: readonly string[],
  budget: AssetBudget
): Promise<readonly PreparedCandidateAsset[]> {
  assertAssetBudget(budget);
  if (inputs.length > budget.maxFiles) throw new Error('Too many project assets.');
  const seen = new Set(textPaths.map((path) => validateAssetPath(path).toLowerCase()));
  let total = 0;
  const candidates: Array<{ path: string; mediaType: CandidateAssetMediaType; bytes: Uint8Array }> = [];
  for (const input of inputs) {
    const path = validateAssetPath(input.path);
    const key = path.toLowerCase();
    if (seen.has(key)) throw new Error('Duplicate or conflicting project path.');
    seen.add(key);
    const extension = path.split('/').at(-1)?.split('.').at(-1)?.toLowerCase() ?? '';
    const mediaType = Object.hasOwn(MEDIA_BY_EXTENSION, extension) && path.split('/').at(-1)?.includes('.')
      ? MEDIA_BY_EXTENSION[extension] : undefined;
    if (!mediaType) throw new Error('Unsupported candidate asset type.');
    if (!(input.bytes instanceof Uint8Array) || input.bytes.byteLength === 0 ||
        input.bytes.byteLength > budget.maxFileBytes ||
        input.bytes.byteLength > budget.maxTotalBytes - total) {
      throw new Error('Project asset byte budget exceeded.');
    }
    total += input.bytes.byteLength;
    if (!matchesHeader(input.bytes, mediaType)) throw new Error('Asset header does not match its extension.');
    candidates.push({ path, mediaType, bytes: input.bytes });
  }

  // Snapshot after all cheap checks pass, before the first asynchronous hash.
  // A caller cannot mutate later input bytes while earlier digests are pending.
  const snapshots = candidates.map((candidate) => ({ ...candidate, bytes: Uint8Array.from(candidate.bytes) }));
  const results: PreparedCandidateAsset[] = [];
  for (const candidate of snapshots) {
    const digest = await crypto.subtle.digest('SHA-256', candidate.bytes);
    results.push(Object.freeze({
      descriptor: Object.freeze({
        path: candidate.path,
        mediaType: candidate.mediaType,
        byteLength: candidate.bytes.byteLength,
        sha256: Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join(''),
      }),
      bytes: candidate.bytes,
    }));
  }
  return Object.freeze(results);
}

/** Existing descriptor-only API, with the same validation and snapshot semantics. */
export async function preflightCandidateAssets(
  inputs: readonly CandidateAssetInput[],
  textPaths: readonly string[],
  budget: AssetBudget
): Promise<readonly CandidateAssetDescriptor[]> {
  const prepared = await prepareCandidateAssetBytes(inputs, textPaths, budget);
  return Object.freeze(prepared.map((asset) => asset.descriptor));
}
