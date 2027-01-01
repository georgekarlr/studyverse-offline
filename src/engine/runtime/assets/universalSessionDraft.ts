import { assetLayout, type AssetLayout } from './assetLayout';
import { prepareCandidateAssetBytes, validateAssetPath, type CandidateAssetInput, type PreparedCandidateAsset } from '../assetPreflight';
import {
  canonicalizeAssetPath,
  UNIVERSAL_ASSET_MAX_FILE_BYTES,
  validateAssetReferenceGraph,
  validateDraftModel,
  validateUniversalAssetBytes,
  validateUniversalAssetAsync,
  type UniversalAssetCategory,
  type ValidatedUniversalAsset,
} from './assetFormatRegistry';

// Editor working-set limits, not an allocation of the device's storage quota.
export const UNIVERSAL_SESSION_DRAFT_BUDGET = Object.freeze({
  maxFiles: 128,
  maxFileBytes: 16 * 1024 * 1024,
  maxTotalBytes: 128 * 1024 * 1024,
});

export const UNIVERSAL_PROJECT_DRAFT_BUDGET = Object.freeze({
  maxFiles: 256,
  maxFileBytes: UNIVERSAL_ASSET_MAX_FILE_BYTES,
  maxTotalBytes: 2035 * 1024 * 1024,
});

export interface UniversalDraftAssetDescriptor extends AssetLayout {
  readonly path: string;
  readonly mimeType: string;
  readonly category: UniversalAssetCategory;
  readonly byteLength: number;
  readonly sha256: string;
  readonly sanitized?: boolean;
  readonly referencedPaths: readonly string[];
}

export interface UniversalDraftAsset {
  readonly descriptor: UniversalDraftAssetDescriptor;
  readonly bytes: Uint8Array;
}

export interface UniversalProjectAssetInput {
  readonly path: string;
  readonly bytes: Uint8Array;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const source: BufferSource =
    bytes.buffer instanceof ArrayBuffer
      ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      : Uint8Array.from(bytes);
  const digest = await crypto.subtle.digest('SHA-256', source);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function prepareUniversalProjectAssets(
  inputs: readonly UniversalProjectAssetInput[],
  sourcePaths: readonly string[],
  options: {
    strictSessionGlb?: boolean;
    existing?: readonly UniversalDraftAsset[];
    maxFiles?: number;
    maxFileBytes?: number;
    maxTotalBytes?: number;
  } = {},
): Promise<readonly UniversalDraftAsset[]> {
  const maxFiles = options.maxFiles ?? UNIVERSAL_PROJECT_DRAFT_BUDGET.maxFiles;
  const maxFileBytes = Math.min(
    options.maxFileBytes ?? UNIVERSAL_PROJECT_DRAFT_BUDGET.maxFileBytes,
    UNIVERSAL_ASSET_MAX_FILE_BYTES,
  );
  const maxTotalBytes = options.maxTotalBytes ?? UNIVERSAL_PROJECT_DRAFT_BUDGET.maxTotalBytes;
  if (inputs.length > maxFiles) {
    throw new Error(`Project cannot hold more than ${maxFiles} binary assets in the editor working set.`);
  }
  const sourceLower = new Set(sourcePaths.map((p) => canonicalizeAssetPath(p).toLowerCase()));
  const seenLower = new Set<string>();
  const previous = new Map(options.existing?.map(asset => [asset.descriptor.path, asset]));
  let totalBytes = 0;
  const pending = inputs.map(({ path: rawPath, bytes }) => {
    const path = canonicalizeAssetPath(rawPath);
    const lower = path.toLowerCase();
    if (sourceLower.has(lower)) throw new Error(`Asset "${path}" conflicts with a source file path.`);
    if (seenLower.has(lower)) throw new Error(`Duplicate project asset path "${path}".`);
    seenLower.add(lower);
    if (!(bytes instanceof Uint8Array) || !bytes.length) throw new Error(`Asset "${path}" is empty or unreadable.`);
    totalBytes += bytes.byteLength;
    if (totalBytes > maxTotalBytes) {
      throw new Error(`Project editor asset working set exceeds ${maxTotalBytes / (1024 * 1024)} MiB budget.`);
    }
    return { path, bytes };
  });

  // Serialize large decoders. Use the resulting references, sanitized bytes
  // and layouts directly for both the graph check and the draft descriptors.
  const validatedList: ValidatedUniversalAsset[] = [];
  const hashes: string[] = [];
  const validation = { maxFileBytes, strictSessionGlb: options.strictSessionGlb };
  for (const { path, bytes } of pending) {
    const prior = previous.get(path);
    const unchanged = prior?.bytes === bytes ? prior.descriptor : undefined;
    if (/\.glb$/i.test(path)) {
      const { asset, sha256 } = await validateDraftModel(path, bytes, validation, unchanged?.sha256);
      validatedList.push(asset);
      hashes.push(sha256);
    } else {
      const asset = unchanged
        ? validateUniversalAssetBytes(path, bytes, validation)
        : await validateUniversalAssetAsync(path, bytes, validation);
      validatedList.push(asset);
      hashes.push(unchanged && asset.bytes === bytes ? unchanged.sha256 : await sha256Hex(asset.bytes));
    }
  }
  validateAssetReferenceGraph(validatedList);

  const out: UniversalDraftAsset[] = validatedList.map((asset, i) =>
    Object.freeze({
      descriptor: Object.freeze({
        path: asset.path,
        mimeType: asset.mimeType,
        category: asset.category,
        byteLength: asset.byteLength,
        sha256: hashes[i],
        ...assetLayout(asset),
        ...(asset.sanitized ? { sanitized: true } : {}),
        referencedPaths: asset.referencedPaths,
      }),
      bytes: asset.bytes,
    }),
  );
  out.sort((a, b) => a.descriptor.path.localeCompare(b.descriptor.path));
  return Object.freeze(out);
}

export async function readUniversalProjectAssetFiles(
  sourcePaths: readonly string[],
  existing: readonly UniversalDraftAsset[],
  additions: ReadonlyArray<{ readonly path: string; readonly file: Pick<File, 'size' | 'arrayBuffer'> }>,
  options: { strictSessionGlb?: boolean } = {},
): Promise<readonly UniversalDraftAsset[]> {
  if (additions.length === 0) return existing;
  const maxFileBytes = UNIVERSAL_PROJECT_DRAFT_BUDGET.maxFileBytes;
  const maxFiles = UNIVERSAL_PROJECT_DRAFT_BUDGET.maxFiles;
  const maxTotalBytes = UNIVERSAL_PROJECT_DRAFT_BUDGET.maxTotalBytes;
  const sourceLower = new Set(sourcePaths.map((p) => canonicalizeAssetPath(p).toLowerCase()));
  const byPath = new Map<string, UniversalProjectAssetInput>(
    existing.map((a) => [a.descriptor.path, { path: a.descriptor.path, bytes: a.bytes }]),
  );

  let projectedCount = byPath.size;
  let projectedBytes = existing.reduce((sum, a) => sum + a.descriptor.byteLength, 0);
  const stagedReads: Array<{ path: string; file: Pick<File, 'size' | 'arrayBuffer'> }> = [];

  for (const item of additions) {
    const path = canonicalizeAssetPath(item.path);
    const lower = path.toLowerCase();
    if (sourceLower.has(lower)) {
      throw new Error(`Asset "${path}" conflicts with a source file.`);
    }
    for (const existingPath of byPath.keys()) {
      if (existingPath.toLowerCase() === lower && existingPath !== path) {
        throw new Error(`Use the exact existing path "${existingPath}" to replace this asset.`);
      }
    }
    if (!Number.isSafeInteger(item.file.size) || item.file.size <= 0 || item.file.size > maxFileBytes) {
      throw new Error(`Asset "${path}" must be greater than 0 bytes and at most ${Math.round(maxFileBytes / (1024 * 1024))} MiB.`);
    }
    if (!byPath.has(path)) {
      projectedCount += 1;
    }
    projectedBytes += item.file.size;
    if (projectedCount > maxFiles) {
      throw new Error(`Project cannot hold more than ${maxFiles} binary assets in the editor working set.`);
    }
    if (projectedBytes > maxTotalBytes) {
      throw new Error(`Project editor asset working set exceeds ${(maxTotalBytes / (1024 * 1024)).toFixed(0)} MiB budget.`);
    }
    stagedReads.push({ path, file: item.file });
  }

  for (const item of stagedReads) {
    const bytes = new Uint8Array(await item.file.arrayBuffer());
    if (bytes.byteLength !== item.file.size) {
      throw new Error(`Asset "${item.path}" changed while reading.`);
    }
    byPath.set(item.path, { path: item.path, bytes });
  }
  return prepareUniversalProjectAssets([...byPath.values()], sourcePaths, options);
}

export async function readUniversalProjectAssetFile(
  sourcePaths: readonly string[],
  existing: readonly UniversalDraftAsset[],
  rawPath: string,
  file: Pick<File, 'size' | 'arrayBuffer'>,
  options: { strictSessionGlb?: boolean } = {},
): Promise<readonly UniversalDraftAsset[]> {
  return readUniversalProjectAssetFiles(sourcePaths, existing, [{ path: rawPath, file }], options);
}

export async function prepareUniversalSessionDraft(
  inputs: readonly CandidateAssetInput[],
  sourcePaths: readonly string[],
): Promise<readonly PreparedCandidateAsset[]> {
  // The shared candidate codec checks bounds, collisions and hashes before publication.
  const prepared = await prepareCandidateAssetBytes(inputs, sourcePaths, UNIVERSAL_SESSION_DRAFT_BUDGET);
  const checked: ValidatedUniversalAsset[] = [];
  for (const asset of prepared) {
    if (asset.descriptor.mediaType !== 'image/png' && asset.descriptor.mediaType !== 'model/gltf-binary') {
      throw new Error('The Session Explorer currently supports static PNG and self-contained GLB models.');
    }
    const info = await validateUniversalAssetAsync(asset.descriptor.path,asset.bytes,{
      strictSessionGlb:true, sha256:asset.descriptor.sha256,
    });
    if (info.mimeType !== asset.descriptor.mediaType) throw new Error('Asset media type mismatch.');
    checked.push(info);
  }
  validateAssetReferenceGraph(checked);
  return Object.freeze(prepared.map((item,i) => Object.freeze({...item,...assetLayout(checked[i])})));
}

export async function readUniversalSessionDraftFile(
  sourcePaths: readonly string[],
  existing: readonly PreparedCandidateAsset[],
  rawPath: string,
  file: Pick<File, 'size'|'arrayBuffer'>,
): Promise<readonly PreparedCandidateAsset[]> {
  const path = validateAssetPath(rawPath);
  if (!/\.(png|glb)$/i.test(path)) throw new Error('Choose a .png or .glb project asset path.');
  if (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size > UNIVERSAL_SESSION_DRAFT_BUDGET.maxFileBytes) throw new Error('Session draft assets must be at most 16 MiB each.');
  const lower = path.toLowerCase();
  if (sourcePaths.some(p => validateAssetPath(p).toLowerCase() === lower)) throw new Error('Asset conflicts with a source file.');
  if (existing.some(a => a.descriptor.path.toLowerCase() === lower && a.descriptor.path !== path)) throw new Error('Use the exact existing path to replace this asset.');
  const remaining = existing.filter(a => a.descriptor.path !== path);
  if (remaining.length >= UNIVERSAL_SESSION_DRAFT_BUDGET.maxFiles || remaining.reduce((sum,a)=>sum+a.descriptor.byteLength,0)+file.size>UNIVERSAL_SESSION_DRAFT_BUDGET.maxTotalBytes) throw new Error('Session editor working-set budget exceeded.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength !== file.size) throw new Error('Asset bytes changed while reading.');
  return prepareUniversalSessionDraft([...remaining.map(a=>({path:a.descriptor.path,bytes:a.bytes})),{path,bytes}],sourcePaths);
}
