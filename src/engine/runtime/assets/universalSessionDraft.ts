import { prepareCandidateAssetBytes, validateAssetPath, type CandidateAssetInput, type PreparedCandidateAsset } from '../assetPreflight';
import { validateUniversalAssetBytes, validateAssetReferenceGraph } from './assetFormatRegistry';
import { decodeStaticPng } from '../staticPngDecode.js';

// Editor working-set limits, not an allocation of the device's storage quota.
// Larger multi-resource projects require the descriptor-only editor (P10).
export const UNIVERSAL_SESSION_DRAFT_BUDGET = Object.freeze({
  maxFiles: 128,
  maxFileBytes: 16 * 1024 * 1024,
  maxTotalBytes: 128 * 1024 * 1024,
});

export async function prepareUniversalSessionDraft(
  inputs: readonly CandidateAssetInput[],
  sourcePaths: readonly string[],
): Promise<readonly PreparedCandidateAsset[]> {
  // The shared candidate codec checks bounds, collisions and hashes before publication.
  const prepared = await prepareCandidateAssetBytes(inputs, sourcePaths, UNIVERSAL_SESSION_DRAFT_BUDGET);
  const checked = [];
  for (const asset of prepared) {
    if (asset.descriptor.mediaType !== 'image/png' && asset.descriptor.mediaType !== 'model/gltf-binary') {
      throw new Error('The Session Explorer currently supports static PNG and self-contained GLB models.');
    }
    const info = validateUniversalAssetBytes(asset.descriptor.path, asset.bytes, { strictSessionGlb: true });
    if (info.mimeType !== asset.descriptor.mediaType) throw new Error('Asset media type mismatch.');
    if (info.mimeType === 'image/png') {
      const decoded = await decodeStaticPng(asset.bytes);
      if (decoded.width !== info.width || decoded.height !== info.height) throw new Error('PNG decoded dimensions do not match its header.');
    }
    checked.push(info);
  }
  validateAssetReferenceGraph(checked);
  return prepared;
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
