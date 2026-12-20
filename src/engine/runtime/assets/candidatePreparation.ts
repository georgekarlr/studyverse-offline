import { convertTextureToPng, textureSourcePattern } from './textureImport';
import {
  canonicalizeAssetPath,
  getUnsupportedFormatReason,
  getUniversalAssetFormatCapability,
  UNIVERSAL_ASSET_ACCEPT_ATTRIBUTE,
  UNIVERSAL_ASSET_MAX_FILE_BYTES,
  validateAssetReferenceGraph,
  validateUniversalAssetBatchAsync,
  validateUniversalAssetBytes,
  type ValidatedUniversalAsset,
} from './assetFormatRegistry';
import {
  convertAuthoringModelToGlb,
  deriveConvertedGlbPath,
  getAuthoringModelFormat,
  getModelCompatibilityInfo,
  inspectAuthoringModelCandidate,
  MODEL_ADAPTER_LIMITS,
  type AuthoringModelFormat,
  type ModelCompanionFile,
  type ModelConversionOptions,
  type ModelInspectionSummary,
  type ModelUnitScale,
  type ModelUpAxis,
} from './modelConversionAdapters';
import {
  UNIVERSAL_PROJECT_DRAFT_BUDGET,
  type UniversalDraftAsset,
  type UniversalProjectAssetInput,
} from './universalSessionDraft';
import { classifyRawRuntimeErrorCode, type GraphicsErrorCode } from '../graphicsDiagnostics';

export type PreparationStage =
  | 'checking_resources'
  | 'checking_compatibility'
  | 'converting'
  | 'ready'
  | 'needs_attention';

export const AUTHORING_MODEL_EXTENSIONS = Object.freeze([
  'glb',
  'obj',
  'stl',
  'ply',
  'off',
  '3mf',
  'usdz',
  'fbx',
  'blend',
] as const);

export const UNIVERSAL_AND_AUTHORING_ACCEPT_ATTRIBUTE = `${UNIVERSAL_ASSET_ACCEPT_ATTRIBUTE},.bmp,.tga,.ply,.off,.3mf,.usdz,.fbx,.blend`;

export function getPreparationStageLabel(stage: PreparationStage): string {
  switch (stage) {
    case 'checking_resources':
      return 'Checking resources';
    case 'checking_compatibility':
      return 'Checking model compatibility';
    case 'converting':
      return 'Converting model to GLB';
    case 'ready':
      return 'Ready';
    case 'needs_attention':
      return 'Needs attention';
  }
}

export interface AssetFilePreflightItem {
  readonly path: string;
  readonly size: number;
}

export interface StagedCandidateFile {
  readonly path: string;
  readonly file: Pick<File, 'size' | 'arrayBuffer'>;
}

export interface PendingModelConversionCandidate {
  readonly id: string;
  readonly sourcePath: string;
  readonly format: AuthoringModelFormat;
  readonly bytes: Uint8Array;
  readonly inspection: ModelInspectionSummary;
  readonly companionFiles: readonly ModelCompanionFile[];
  readonly targetPath: string;
  readonly unitScale: ModelUnitScale;
  readonly upAxis: ModelUpAxis;
}

export interface PartitionedCandidateBatch {
  readonly directUniversalInputs: readonly StagedCandidateFile[];
  readonly authoringModelItems: readonly StagedCandidateFile[];
  readonly companionItems: readonly StagedCandidateFile[];
}

export interface AnalyzedImportBatch {
  readonly directAssets: readonly UniversalDraftAsset[];
  readonly modelReviews: readonly PendingModelConversionCandidate[];
  readonly companionFiles: readonly ModelCompanionFile[];
}

async function computeSha256HexZeroCopy(bytes: Uint8Array): Promise<string> {
  const source: BufferSource =
    bytes.buffer instanceof ArrayBuffer
      ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      : Uint8Array.from(bytes);
  const digest = await crypto.subtle.digest('SHA-256', source);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function preflightAssetFileList(
  items: ReadonlyArray<AssetFilePreflightItem>,
  existingPaths: ReadonlySet<string>,
  existingTotalBytes: number,
  sourcePaths: readonly string[],
  limits: {
    maxFiles?: number;
    maxFileBytes?: number;
    maxTotalBytes?: number;
  } = {}
): void {
  const maxFiles = limits.maxFiles ?? UNIVERSAL_PROJECT_DRAFT_BUDGET.maxFiles;
  const maxFileBytes = Math.min(
    limits.maxFileBytes ?? UNIVERSAL_PROJECT_DRAFT_BUDGET.maxFileBytes,
    UNIVERSAL_ASSET_MAX_FILE_BYTES
  );
  const maxTotalBytes = limits.maxTotalBytes ?? UNIVERSAL_PROJECT_DRAFT_BUDGET.maxTotalBytes;
  const sourceLower = new Set(sourcePaths.map((p) => canonicalizeAssetPath(p).toLowerCase()));
  const incomingLower = new Map<string, string>();
  let totalBytes = Math.max(0, existingTotalBytes);
  let totalCount = existingPaths.size;

  for (const item of items) {
    const cleanPath = canonicalizeAssetPath(item.path);
    const lower = cleanPath.toLowerCase();
    if (sourceLower.has(lower)) {
      throw new Error(`Asset "${cleanPath}" conflicts with a project source file.`);
    }
    if (incomingLower.has(lower) && incomingLower.get(lower) !== cleanPath) {
      throw new Error(`Duplicate asset path casing for "${cleanPath}".`);
    }
    incomingLower.set(lower, cleanPath);

    for (const existingPath of existingPaths) {
      if (existingPath.toLowerCase() === lower && existingPath !== cleanPath) {
        throw new Error(`Use the exact existing path "${existingPath}" to replace this asset.`);
      }
    }

    if (!Number.isSafeInteger(item.size) || item.size <= 0 || item.size > maxFileBytes) {
      throw new Error(
        `Asset "${cleanPath}" must be greater than 0 bytes and at most ${Math.round(maxFileBytes / (1024 * 1024))} MiB.`
      );
    }

    if (!existingPaths.has(cleanPath)) {
      totalCount += 1;
      totalBytes += item.size;
    } else {
      // Adding replacement size conservatively against working-set ceiling before reading
      totalBytes += item.size;
    }

    if (totalCount > maxFiles) {
      throw new Error(`Project cannot hold more than ${maxFiles} binary assets in the editor working set.`);
    }
    if (totalBytes > maxTotalBytes) {
      throw new Error(
        `Project editor asset working set exceeds ${Math.round(maxTotalBytes / (1024 * 1024))} MiB budget.`
      );
    }
  }
}

export function isConversionOnlyModelFormat(pathOrExt: string): boolean {
  const fmt = getAuthoringModelFormat(pathOrExt);
  return fmt === 'ply' || fmt === 'off' || fmt === '3mf' || fmt === 'usdz' || fmt === 'fbx' || fmt === 'blend';
}

export function partitionImportCandidates(
  items: ReadonlyArray<StagedCandidateFile>
): PartitionedCandidateBatch {
  const directUniversalInputs: StagedCandidateFile[] = [];
  const authoringModelItems: StagedCandidateFile[] = [];
  const companionItems: StagedCandidateFile[] = [];

  for (const item of items) {
    const cleanPath = canonicalizeAssetPath(item.path);
    if (isConversionOnlyModelFormat(cleanPath)) {
      authoringModelItems.push({ path: cleanPath, file: item.file });
      continue;
    }
    const cap = getUniversalAssetFormatCapability(cleanPath);
    if (!cap) {
      const reason = getUnsupportedFormatReason(cleanPath);
      throw new Error(reason ?? `Unsupported asset format for "${cleanPath}".`);
    }
    directUniversalInputs.push({ path: cleanPath, file: item.file });
    if (
      cap.extension === 'mtl' ||
      cap.mimeType === 'image/png' ||
      cap.mimeType === 'image/jpeg'
    ) {
      companionItems.push({ path: cleanPath, file: item.file });
    }
  }

  return {
    directUniversalInputs,
    authoringModelItems,
    companionItems,
  };
}

export async function inspectBatchForUniversalAndModels(params: {
  sourcePaths: readonly string[];
  existing: readonly UniversalDraftAsset[];
  items: ReadonlyArray<StagedCandidateFile>;
  strictSessionGlb?: boolean;
  onStageChange?: (stage: PreparationStage) => void;
}): Promise<{
  readonly nextDirectAssets: readonly UniversalDraftAsset[];
  readonly pendingReviews: readonly PendingModelConversionCandidate[];
  readonly conversionRequiredCount: number;
}> {
  const { sourcePaths, existing, items, strictSessionGlb = false, onStageChange } = params;
  onStageChange?.('checking_resources');

  const existingPaths = new Set(existing.map((a) => a.descriptor.path));
  // Only exact direct replacements free space in the resulting draft.
  const replacements = new Set(items.map(item => canonicalizeAssetPath(item.path)));
  const existingTotalBytes = existing.reduce((sum, a) =>
    replacements.has(a.descriptor.path) ? sum : sum + a.descriptor.byteLength, 0);

  preflightAssetFileList(
    items.map((item) => ({ path: item.path, size: item.file.size })),
    existingPaths,
    existingTotalBytes,
    sourcePaths
  );

  const readFileBytes = async (item: StagedCandidateFile): Promise<Uint8Array> => {
    const bytes = new Uint8Array(await item.file.arrayBuffer());
    if (bytes.byteLength !== item.file.size) {
      throw new Error(`Asset "${item.path}" changed while reading.`);
    }
    if (bytes.byteLength > MODEL_ADAPTER_LIMITS.maxInputBytes) {
      throw new Error(`Asset "${item.path}" exceeds 64 MiB limit.`);
    }
    return bytes;
  };

  const staged: StagedCandidateFile[] = [];
  const reserved = new Set([...existingPaths, ...sourcePaths, ...items.map(item => item.path)]
    .map(path => canonicalizeAssetPath(path).toLowerCase()));
  let stagedBytes = existingTotalBytes;
  if (items.some(item => textureSourcePattern.test(item.path))) onStageChange?.('converting');
  for (const item of items) {
    let output = item;
    if (textureSourcePattern.test(item.path)) {
      const path = canonicalizeAssetPath(item.path.replace(textureSourcePattern, '.png'));
      if (reserved.has(path.toLowerCase())) {
        throw new Error('Converted PNG conflicts with another asset. Rename the texture before importing.');
      }
      reserved.add(path.toLowerCase());
      const file = await convertTextureToPng(item.path, await readFileBytes(item));
      output = { path, file };
    }
    stagedBytes += output.file.size;
    if (output.file.size > UNIVERSAL_PROJECT_DRAFT_BUDGET.maxFileBytes ||
        stagedBytes > UNIVERSAL_PROJECT_DRAFT_BUDGET.maxTotalBytes) {
      throw new Error('Converted texture exceeds the project asset budget.');
    }
    staged.push(output);
  }
  const partitioned = partitionImportCandidates(staged);
  onStageChange?.('checking_compatibility');

  // Build map of existing + incoming inputs for universal assets
  const incomingUniversalMap = new Map<string, UniversalProjectAssetInput>(
    existing.map((a) => [a.descriptor.path, { path: a.descriptor.path, bytes: a.bytes }])
  );
  const companionFiles: ModelCompanionFile[] = existing
    .filter(
      (a) =>
        a.descriptor.path.toLowerCase().endsWith('.mtl') ||
        a.descriptor.mimeType === 'image/png' ||
        a.descriptor.mimeType === 'image/jpeg'
    )
    .map((a) => ({ path: a.descriptor.path, bytes: a.bytes }));

  for (const item of partitioned.directUniversalInputs) {
    const bytes = await readFileBytes(item);
    incomingUniversalMap.set(item.path, { path: item.path, bytes });
    if (
      partitioned.companionItems.some((c) => c.path === item.path)
    ) {
      companionFiles.push({ path: item.path, bytes });
    }
  }

  let nextDirectAssets = existing;
  if (partitioned.directUniversalInputs.length > 0) {
    const inputs = [...incomingUniversalMap.values()];
    const existingByPath = new Map(existing.map((a) => [a.descriptor.path, a]));
    const incomingPaths = new Set(partitioned.directUniversalInputs.map((i) => i.path));

    const validatedSyncList: ValidatedUniversalAsset[] = [];
    const itemsToValidateAsync: Array<{ path: string; bytes: Uint8Array; sha256: string }> = [];
    const shaByPath = new Map<string, string>();

    for (const input of inputs) {
      const prior = existingByPath.get(input.path);
      if (prior && !incomingPaths.has(input.path) && prior.bytes === input.bytes) {
        const validated = validateUniversalAssetBytes(input.path, input.bytes, {
          strictSessionGlb,
        });
        validatedSyncList.push(validated);
        shaByPath.set(input.path, prior.descriptor.sha256);
        // Existing drafts may predate the current embedded-image policy.
        if (validated.mimeType === 'model/gltf-binary') itemsToValidateAsync.push({path:validated.path, bytes:validated.bytes, sha256:prior.descriptor.sha256});
        continue;
      }
      const validated = validateUniversalAssetBytes(input.path, input.bytes, {
        strictSessionGlb,
      });
      const sha256 = await computeSha256HexZeroCopy(validated.bytes);
      validatedSyncList.push(validated);
      shaByPath.set(input.path, sha256);
      itemsToValidateAsync.push({ path: validated.path, bytes: validated.bytes, sha256 });
    }

    validateAssetReferenceGraph(validatedSyncList);
    if (itemsToValidateAsync.length > 0) {
      await validateUniversalAssetBatchAsync(itemsToValidateAsync, {
        strictSessionGlb,
        concurrency: 2,
      });
    }

    nextDirectAssets = Object.freeze(
      validatedSyncList
        .map((asset) =>
          Object.freeze({
            descriptor: Object.freeze({
              path: asset.path,
              mimeType: asset.mimeType,
              category: asset.category,
              byteLength: asset.byteLength,
              sha256: shaByPath.get(asset.path)!,
              ...(asset.width !== undefined ? { width: asset.width } : {}),
              ...(asset.height !== undefined ? { height: asset.height } : {}),
              ...(asset.sanitized ? { sanitized: true } : {}),
              referencedPaths: asset.referencedPaths,
            }),
            bytes: asset.bytes,
          })
        )
        .sort((a, b) => a.descriptor.path.localeCompare(b.descriptor.path))
    );
  }

  const pendingReviews: PendingModelConversionCandidate[] = [];
  for (let i = 0; i < partitioned.authoringModelItems.length; i += 1) {
    const item = partitioned.authoringModelItems[i];
    const bytes = await readFileBytes(item);
    const inspection = await inspectAuthoringModelCandidate(item.path, bytes, {
      companionFiles,
      strictSessionGlb,
    });
    pendingReviews.push({
      id: `${item.path}:${i}`,
      sourcePath: item.path,
      format: inspection.format,
      bytes,
      inspection,
      companionFiles,
      targetPath: inspection.suggestedTargetPath || deriveConvertedGlbPath(item.path),
      unitScale: inspection.detectedUnitScale ?? 'm',
      upAxis: inspection.detectedUpAxis ?? 'y-up',
    });
  }

  if (pendingReviews.length > 0) {
    onStageChange?.('needs_attention');
  } else {
    onStageChange?.('ready');
  }

  return {
    nextDirectAssets,
    pendingReviews,
    conversionRequiredCount: pendingReviews.length,
  };
}

export async function inspectSingleModelForConversion(params: {
  path: string;
  file: Pick<File, 'size' | 'arrayBuffer'>;
  existing: readonly UniversalDraftAsset[];
  strictSessionGlb?: boolean;
}): Promise<PendingModelConversionCandidate> {
  const cleanPath = canonicalizeAssetPath(params.path);
  const fmt = getAuthoringModelFormat(cleanPath);
  if (!fmt) {
    throw new Error(`"${cleanPath}" is not a supported 3D authoring model format.`);
  }
  if (!Number.isSafeInteger(params.file.size) || params.file.size <= 0 || params.file.size > MODEL_ADAPTER_LIMITS.maxInputBytes) {
    throw new Error(`Model "${cleanPath}" must be between 1 byte and 64 MiB.`);
  }
  const bytes = new Uint8Array(await params.file.arrayBuffer());
  if (bytes.byteLength !== params.file.size) {
    throw new Error(`Model "${cleanPath}" changed while reading.`);
  }
  const companionFiles: ModelCompanionFile[] = params.existing
    .filter(
      (a) =>
        a.descriptor.path.toLowerCase().endsWith('.mtl') ||
        a.descriptor.mimeType === 'image/png' ||
        a.descriptor.mimeType === 'image/jpeg'
    )
    .map((a) => ({ path: a.descriptor.path, bytes: a.bytes }));
  const inspection = await inspectAuthoringModelCandidate(cleanPath, bytes, {
    companionFiles,
    strictSessionGlb: params.strictSessionGlb,
  });
  return {
    id: `${cleanPath}:single`,
    sourcePath: cleanPath,
    format: inspection.format,
    bytes,
    inspection,
    companionFiles,
    targetPath: inspection.suggestedTargetPath,
    unitScale: inspection.detectedUnitScale ?? 'm',
    upAxis: inspection.detectedUpAxis ?? 'y-up',
  };
}

export async function convertAndMergeAuthoringModels(params: {
  sourcePaths: readonly string[];
  existing: readonly UniversalDraftAsset[];
  conversions: ReadonlyArray<{
    readonly candidate: PendingModelConversionCandidate;
    readonly targetPath: string;
    readonly unitScale: ModelUnitScale;
    readonly upAxis: ModelUpAxis;
  }>;
  strictSessionGlb?: boolean;
  onStageChange?: (stage: PreparationStage) => void;
}): Promise<{
  readonly assets: readonly UniversalDraftAsset[];
  readonly convertedPaths: readonly string[];
}> {
  const { sourcePaths, existing, conversions, strictSessionGlb = false, onStageChange } = params;
  onStageChange?.('converting');

  const sourceLower = new Set(sourcePaths.map((p) => canonicalizeAssetPath(p).toLowerCase()));
  const byPath = new Map<string, UniversalProjectAssetInput>(
    existing.map((a) => [a.descriptor.path, { path: a.descriptor.path, bytes: a.bytes }])
  );
  const convertedPaths: string[] = [];

  for (const item of conversions) {
    if (!item.candidate.inspection.directConversionSupported) {
      const info = getModelCompatibilityInfo(item.candidate.format);
      throw new Error(
        info?.failureOrChecklistNote ??
          'This model requires offline Blender export to GLB 2.0 before importing.'
      );
    }
    const targetPath = deriveConvertedGlbPath(item.candidate.sourcePath, item.targetPath);
    if (convertedPaths.some(path => path.toLowerCase() === targetPath.toLowerCase()) ||
        ((item.candidate.format === 'ply' || item.candidate.format === 'off') &&
          existing.some(asset => asset.descriptor.path.toLowerCase() === targetPath.toLowerCase()))) {
      throw new Error('Choose a different GLB destination for each converted model.');
    }
    if (sourceLower.has(targetPath.toLowerCase())) {
      throw new Error(`Converted target path "${targetPath}" conflicts with a source file.`);
    }
    const options: ModelConversionOptions = {
      targetPath,
      unitScale: item.unitScale,
      upAxis: item.upAxis,
      companionFiles: item.candidate.companionFiles,
      strictSessionGlb,
    };
    const result = await convertAuthoringModelToGlb(
      item.candidate.sourcePath,
      item.candidate.bytes,
      options
    );
    byPath.set(result.outputPath, { path: result.outputPath, bytes: result.bytes });
    convertedPaths.push(result.outputPath);
  }

  onStageChange?.('checking_resources');

  const existingByPath = new Map(existing.map((a) => [a.descriptor.path, a]));
  const convertedSet = new Set(convertedPaths);
  const validatedList: ValidatedUniversalAsset[] = [];
  const asyncQueue: Array<{ path: string; bytes: Uint8Array; sha256: string }> = [];
  const shaByPath = new Map<string, string>();
  let totalBytes = 0;

  if (byPath.size > UNIVERSAL_PROJECT_DRAFT_BUDGET.maxFiles) {
    throw new Error(
      `Project cannot hold more than ${UNIVERSAL_PROJECT_DRAFT_BUDGET.maxFiles} binary assets.`
    );
  }

  for (const input of byPath.values()) {
    const validated = validateUniversalAssetBytes(input.path, input.bytes, {
      strictSessionGlb,
      maxFileBytes: UNIVERSAL_PROJECT_DRAFT_BUDGET.maxFileBytes,
    });
    totalBytes += validated.byteLength;
    if (totalBytes > UNIVERSAL_PROJECT_DRAFT_BUDGET.maxTotalBytes) {
      throw new Error('Project editor asset working set exceeds budget.');
    }
    const prior = existingByPath.get(validated.path);
    const sha256 =
      prior && !convertedSet.has(validated.path) && prior.bytes === validated.bytes
        ? prior.descriptor.sha256
        : await computeSha256HexZeroCopy(validated.bytes);
    validatedList.push(validated);
    shaByPath.set(validated.path, sha256);
    if (convertedSet.has(validated.path) || validated.mimeType === 'model/gltf-binary') {
      asyncQueue.push({ path: validated.path, bytes: validated.bytes, sha256 });
    }
  }

  validateAssetReferenceGraph(validatedList);
  if (asyncQueue.length > 0) {
    await validateUniversalAssetBatchAsync(asyncQueue, {
      strictSessionGlb,
      concurrency: 2,
    });
  }

  const out: UniversalDraftAsset[] = validatedList
    .map((asset) =>
      Object.freeze({
        descriptor: Object.freeze({
          path: asset.path,
          mimeType: asset.mimeType,
          category: asset.category,
          byteLength: asset.byteLength,
          sha256: shaByPath.get(asset.path)!,
          ...(asset.width !== undefined ? { width: asset.width } : {}),
          ...(asset.height !== undefined ? { height: asset.height } : {}),
          ...(asset.sanitized ? { sanitized: true } : {}),
          referencedPaths: asset.referencedPaths,
        }),
        bytes: asset.bytes,
      })
    )
    .sort((a, b) => a.descriptor.path.localeCompare(b.descriptor.path));

  onStageChange?.('ready');
  return {
    assets: Object.freeze(out),
    convertedPaths,
  };
}

/**
 * Translates low-level asset/GLB/conversion failures into safe, user-friendly
 * messages that never expose file paths, URLs, shader lines, or stack traces.
 */
export function mapAssetFailureToSafeMessage(err: unknown): {
  readonly code: GraphicsErrorCode;
  readonly message: string;
} {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const lower = raw.toLowerCase();

  if (lower.includes('converted png conflicts') || lower.includes('different glb destination')) {
    return { code: 'capability_unsupported', message: 'Choose a unique destination for each converted asset.' };
  }
  if (lower.includes('true-color tga')) {
    return { code: 'capability_unsupported', message: 'Use a 24-bit or 32-bit uncompressed BMP or true-color TGA texture.' };
  }
  if (lower.includes('static ply or off')) {
    return { code: 'capability_unsupported', message: 'Use a static PLY or OFF mesh with triangle or convex quad faces.' };
  }
  if (
    lower.includes('embedded') &&
    (lower.includes('dimension') || lower.includes('pixel') || lower.includes('size') || lower.includes('limit') || lower.includes('too many') || lower.includes('exceeds'))
  ) {
    return {
      code: 'asset_too_large',
      message: 'An embedded model texture exceeds offline image dimensions or byte limits.',
    };
  }
  if (
    lower.includes('too large') ||
    lower.includes('exceeds') ||
    lower.includes('budget') ||
    lower.includes('compression ratio') ||
    lower.includes('zip64')
  ) {
    return {
      code: 'asset_too_large',
      message: 'This resource exceeds the offline asset size or complexity budget.',
    };
  }
  if (
    lower.includes('unsupported') ||
    lower.includes('extension') ||
    lower.includes('external') ||
    lower.includes('.blend') ||
    lower.includes('blender') ||
    lower.includes('usdc') ||
    lower.includes('binary fbx')
  ) {
    return {
      code: 'capability_unsupported',
      message: 'This model or asset format must be converted to self-contained GLB 2.0 before playback.',
    };
  }
  if (
    lower.includes('missing') ||
    lower.includes('not found') ||
    lower.includes('referenced')
  ) {
    return {
      code: 'asset_missing',
      message: 'A referenced local resource or material texture is missing from the project assets.',
    };
  }
  if (
    lower.includes('sha-256') ||
    lower.includes('crc') ||
    lower.includes('corrupt') ||
    lower.includes('truncated') ||
    lower.includes('invalid') ||
    lower.includes('malformed') ||
    lower.includes('doctype') ||
    lower.includes('entity') ||
    lower.includes('png') ||
    lower.includes('jpeg') ||
    lower.includes('glb')
  ) {
    return {
      code: 'asset_integrity',
      message: 'A local model or texture failed safety and format verification.',
    };
  }

  const classified = classifyRawRuntimeErrorCode(raw);
  if (classified === 'asset_too_large') {
    return {
      code: 'asset_too_large',
      message: 'A requested resource exceeded the active offline budget.',
    };
  }
  if (classified === 'asset_missing') {
    return {
      code: 'asset_missing',
      message: 'A required local asset could not be found in this game package.',
    };
  }
  if (classified === 'asset_integrity') {
    return {
      code: 'asset_integrity',
      message: 'A local game resource failed integrity verification.',
    };
  }
  return {
    code: classified,
    message: 'Unable to prepare a local game asset safely.',
  };
}
