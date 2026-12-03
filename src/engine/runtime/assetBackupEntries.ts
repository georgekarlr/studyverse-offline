import {
  assertAssetBudget,
  prepareCandidateAssetBytes,
  validateAssetPath,
  type AssetBudget,
  type CandidateAssetDescriptor,
  type CandidateAssetInput,
  type PreparedCandidateAsset,
} from './assetPreflight';

// Internal P05 experiment: a bounded JSON field codec, not a new game package,
// an exported library backup version, or an enabled import path.
export interface AssetBackupEntry extends CandidateAssetDescriptor {
  readonly dataBase64: string;
}

const ENTRY_KEYS = ['path', 'mediaType', 'byteLength', 'sha256', 'dataBase64'] as const;

function sameDescriptor(a: CandidateAssetDescriptor, b: CandidateAssetDescriptor): boolean {
  return a.path === b.path && a.mediaType === b.mediaType &&
    a.byteLength === b.byteLength && a.sha256 === b.sha256;
}

function encodeBase64(bytes: Uint8Array): string {
  // Avoid spreading a large byte array into a single function call.
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)));
  }
  return btoa(chunks.join(''));
}

function checkDescriptor(value: unknown): asserts value is CandidateAssetDescriptor {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid asset backup descriptor.');
  }
  const d = value as Partial<CandidateAssetDescriptor>;
  if (typeof d.path !== 'string' || validateAssetPath(d.path) !== d.path ||
      typeof d.mediaType !== 'string' ||
      !['image/png', 'image/jpeg', 'image/webp', 'model/gltf-binary'].includes(d.mediaType) ||
      !Number.isSafeInteger(d.byteLength) || (d.byteLength ?? 0) <= 0 ||
      typeof d.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(d.sha256)) {
    throw new Error('Invalid asset backup descriptor.');
  }
}

/** Recompute descriptors from exact bytes before exporting. */
export async function encodeAssetBackupEntries(
  assets: readonly PreparedCandidateAsset[],
  textPaths: readonly string[],
  budget: AssetBudget
): Promise<readonly AssetBackupEntry[]> {
  assertAssetBudget(budget);
  if (assets.length > budget.maxFiles) throw new Error('Too many backup assets.');
  for (const asset of assets) checkDescriptor(asset.descriptor);
  // Copy metadata synchronously so an async hash cannot race caller mutation.
  const descriptors = assets.map((asset) => ({...asset.descriptor}));
  const prepared = await prepareCandidateAssetBytes(
    assets.map(({descriptor, bytes}) => ({path:descriptor.path, bytes})), textPaths, budget
  );
  return Object.freeze(prepared.map((asset, index) => {
    if (!sameDescriptor(asset.descriptor, descriptors[index])) {
      throw new Error('Asset integrity mismatch. A complete backup cannot be exported.');
    }
    return Object.freeze({...asset.descriptor, dataBase64:encodeBase64(asset.bytes)});
  }));
}

interface CheckedEntry {
  readonly descriptor: CandidateAssetDescriptor;
  readonly dataBase64: string;
}

/** Validate every entry and aggregate decoded size before any base64 decoding. */
function checkEntries(raw: unknown, textPaths: readonly string[], budget: AssetBudget): CheckedEntry[] {
  assertAssetBudget(budget);
  if (!Array.isArray(raw)) throw new Error('Invalid backup asset list.');
  if (raw.length > budget.maxFiles) throw new Error('Too many backup assets.');
  const seen = new Set(textPaths.map((path) => validateAssetPath(path).toLowerCase()));
  let total = 0;
  const checked: CheckedEntry[] = [];
  for (const value of raw) {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).length !== ENTRY_KEYS.length ||
        !ENTRY_KEYS.every((key) => Object.hasOwn(value, key))) {
      throw new Error('Invalid backup asset entry.');
    }
    checkDescriptor(value);
    const key = value.path.toLowerCase();
    if (seen.has(key)) throw new Error('Duplicate or conflicting backup asset path.');
    seen.add(key);
    const {path, mediaType, byteLength, sha256} = value;
    if (byteLength > budget.maxFileBytes || byteLength > budget.maxTotalBytes - total) {
      throw new Error('Backup asset byte budget exceeded.');
    }
    total += byteLength;
    const data = (value as AssetBackupEntry).dataBase64;
    const padding = (3 - byteLength % 3) % 3;
    if (typeof data !== 'string' || data.length !== 4 * Math.ceil(byteLength / 3) ||
        !/^[A-Za-z0-9+/]*={0,2}$/.test(data) ||
        (data.length - data.replace(/=+$/, '').length) !== padding) {
      throw new Error('Invalid backup asset base64 or byte length.');
    }
    checked.push({descriptor:{path, mediaType, byteLength, sha256},dataBase64:data});
  }
  return checked;
}

/**
 * Validate all metadata, lengths, paths and SHA-256 digests before returning
 * any usable bytes. The outer JSON reader must impose its own raw file and
 * full-library aggregate limits before parsing. Header validation here is
 * not a substitute for full image/model decoding.
 */
export async function decodeAssetBackupEntries(
  raw: unknown, textPaths: readonly string[], budget: AssetBudget
): Promise<readonly PreparedCandidateAsset[]> {
  const checked = checkEntries(raw, textPaths, budget);
  const inputs: CandidateAssetInput[] = checked.map(({descriptor,dataBase64}) => {
    let bytes: Uint8Array;
    try { bytes = Uint8Array.from(atob(dataBase64), (char) => char.charCodeAt(0)); }
    catch { throw new Error('Invalid backup asset base64.'); }
    // Reject noncanonical padding bits or other alternate encodings.
    if (bytes.byteLength !== descriptor.byteLength || encodeBase64(bytes) !== dataBase64) {
      throw new Error('Invalid backup asset base64 or byte length.');
    }
    return {path:descriptor.path, bytes};
  });
  const prepared = await prepareCandidateAssetBytes(inputs, textPaths, budget);
  for (let i = 0; i < prepared.length; i++) {
    if (!sameDescriptor(prepared[i].descriptor, checked[i].descriptor)) {
      throw new Error('Backup asset integrity mismatch. Existing data was preserved.');
    }
  }
  return prepared;
}
