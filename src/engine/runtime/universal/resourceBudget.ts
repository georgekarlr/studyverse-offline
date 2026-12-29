import type { AssetDescriptorEntry } from '../assets/scopedAssetBroker';
import type { RendererSupportStatus } from '../graphicsDiagnostics';

/**
 * Pure runtime capacity, capability normalization, and decoded allocation budget helpers.
 *
 * Host-safe and persistence-free so it can be shared between pure unit tests,
 * host IDE diagnostics, and capability estimation without inflating standalone host bundles.
 */

export const DEFAULT_CONSERVATIVE_WORKING_SET_BYTES = 96 * 1024 * 1024; // 96 MiB conservative fallback
export const LOW_MEMORY_WORKING_SET_BYTES = 64 * 1024 * 1024;
export const MEDIUM_MEMORY_WORKING_SET_BYTES = 160 * 1024 * 1024;
export const HIGH_MEMORY_WORKING_SET_BYTES = 256 * 1024 * 1024;
export const MAX_TRANSFER_RESERVATION_BYTES = 64 * 1024 * 1024;

export const MAX_SAFE_TEXTURE_DIMENSION = 4096;
export const DEFAULT_RECOMMENDED_TEXTURE_DIM = 2048;

export const SINGLE_IMAGE_DECODED_WARN_BYTES = 16 * 1024 * 1024; // e.g. 2048x2048 RGBA = 16 MiB
export const PROJECT_DECODED_IMAGE_WARN_BYTES = 64 * 1024 * 1024;
export const PROJECT_ACTIVE_ASSETS_WARN_BYTES = 96 * 1024 * 1024;

export function safeMultiplyBytes(...factors: readonly number[]): number {
  let acc = 1;
  for (const raw of factors) {
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return 0;
    const truncated = Math.floor(n);
    if (truncated === 0) return 0;
    if (acc > Math.floor(Number.MAX_SAFE_INTEGER / truncated)) {
      return Number.MAX_SAFE_INTEGER;
    }
    acc *= truncated;
  }
  return acc;
}

export function safeAddBytes(...terms: readonly number[]): number {
  let acc = 0;
  for (const raw of terms) {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) continue;
    const truncated = Math.floor(n);
    if (acc >= Number.MAX_SAFE_INTEGER - truncated) {
      return Number.MAX_SAFE_INTEGER;
    }
    acc += truncated;
  }
  return acc;
}

export interface HardwareCapabilityHints {
  readonly deviceMemoryGiB?: number | null;
  readonly hardwareConcurrency?: number | null;
  readonly maxTextureSize?: number | null;
  readonly maxRenderbufferSize?: number | null;
  readonly devicePixelRatio?: number | null;
  readonly reportedGpuBudgetBytes?: number | null;
  readonly v2RangeSupported?: boolean;
}

export interface ConservativeRuntimeBudget {
  readonly workingSetBudgetBytes: number;
  readonly decodedBudgetBytes: number;
  readonly encodedCacheBudgetBytes: number;
  readonly transferReservationBytes: number;
  readonly pinnedBudgetBytes: number;
  readonly reportedGpuBudgetBytes: number | null;
  readonly maxActiveAssetBytes: number;
  readonly maxConcurrentDecodes: number;
  readonly recommendedMaxTextureSize: number;
  readonly recommendedMaxDpr: number;
  readonly memoryHintAvailable: boolean;
}

export interface AdvisoryRuntimePolicy {
  readonly workingSetBudgetBytes: number;
  readonly decodedBudgetBytes: number;
  readonly encodedCacheBudgetBytes: number;
  readonly transferReservationBytes: number;
  readonly pinnedBudgetBytes: number;
  readonly maxConcurrentDecodes: number;
  readonly recommendedMaxTextureSize: number;
  readonly recommendedMaxDpr: number;
  readonly v2RangeSupported: boolean;
}

export interface ResourceBudgetDiagnostic {
  readonly filePath: string;
  readonly severity: 'error' | 'warning';
  readonly line?: number;
  readonly message: string;
}

export function estimateImageDecodedBytes(
  width: number,
  height: number,
  bytesPerPixel = 4
): number {
  const bpp = Math.max(1, Math.min(16, Math.floor(Number(bytesPerPixel) || 4)));
  return safeMultiplyBytes(width, height, bpp);
}

export function estimateMeshAllocationBytes(options: {
  readonly vertexCount?: number;
  readonly indexCount?: number;
  readonly bytesPerVertex?: number;
  readonly bytesPerIndex?: number;
}): number {
  const bpv = Math.max(12, Math.min(256, Math.floor(Number(options.bytesPerVertex) || 32)));
  const bpi = options.bytesPerIndex === 2 ? 2 : 4;
  return safeAddBytes(
    safeMultiplyBytes(options.vertexCount ?? 0, bpv),
    safeMultiplyBytes(options.indexCount ?? 0, bpi)
  );
}

export function estimateAudioDecodedBytes(options: {
  readonly byteLength?: number;
  readonly mimeType?: string;
  readonly sampleRate?: number;
  readonly channels?: number;
  readonly durationSeconds?: number;
}): number {
  const sr = Math.max(8000, Math.min(192000, Math.floor(Number(options.sampleRate) || 48000)));
  const ch = Math.max(1, Math.min(8, Math.floor(Number(options.channels) || 2)));
  if (typeof options.durationSeconds === 'number' && Number.isFinite(options.durationSeconds) && options.durationSeconds > 0) {
    // 32-bit float PCM decoded AudioBuffer estimate with safe ceiling check
    const raw = options.durationSeconds * sr * ch * 4;
    return Number.isFinite(raw) ? Math.min(Number.MAX_SAFE_INTEGER, Math.ceil(raw)) : Number.MAX_SAFE_INTEGER;
  }
  const encodedBytes = Math.max(0, Math.floor(Number(options.byteLength) || 0));
  if (encodedBytes === 0) return 0;
  const mime = String(options.mimeType || '').toLowerCase();
  // Uncompressed WAV/PCM roughly doubles into 32-bit float; compressed codecs (~128kbps mp3/ogg) expand ~8x-10x.
  const expansionFactor =
    mime.includes('wav') || mime.includes('pcm') ? 2 : 9;
  return safeMultiplyBytes(encodedBytes, expansionFactor);
}

export function computeConservativeRuntimeBudget(
  hints: HardwareCapabilityHints = {}
): ConservativeRuntimeBudget {
  const rawMemory = hints.deviceMemoryGiB;
  const memoryHintAvailable =
    typeof rawMemory === 'number' && Number.isFinite(rawMemory) && rawMemory > 0;

  let workingSetBudgetBytes = DEFAULT_CONSERVATIVE_WORKING_SET_BYTES;
  if (memoryHintAvailable) {
    if (rawMemory <= 2) {
      workingSetBudgetBytes = LOW_MEMORY_WORKING_SET_BYTES;
    } else if (rawMemory >= 8) {
      workingSetBudgetBytes = HIGH_MEMORY_WORKING_SET_BYTES;
    } else if (rawMemory >= 4) {
      workingSetBudgetBytes = MEDIUM_MEMORY_WORKING_SET_BYTES;
    }
  }

  const concurrency =
    typeof hints.hardwareConcurrency === 'number' &&
    Number.isFinite(hints.hardwareConcurrency) &&
    hints.hardwareConcurrency > 0
      ? Math.floor(hints.hardwareConcurrency)
      : null;

  const maxConcurrentDecodes =
    memoryHintAvailable && rawMemory <= 2
      ? 2
      : concurrency !== null && concurrency >= 6 && (!memoryHintAvailable || rawMemory >= 4)
      ? 4
      : 2;

  const hwMaxTex =
    typeof hints.maxTextureSize === 'number' &&
    Number.isFinite(hints.maxTextureSize) &&
    hints.maxTextureSize >= 256
      ? Math.floor(hints.maxTextureSize)
      : null;

  const recommendedMaxTextureSize = Math.min(
    MAX_SAFE_TEXTURE_DIMENSION,
    hwMaxTex ?? DEFAULT_RECOMMENDED_TEXTURE_DIM,
    memoryHintAvailable && rawMemory <= 2 ? DEFAULT_RECOMMENDED_TEXTURE_DIM : MAX_SAFE_TEXTURE_DIMENSION
  );

  const rawDpr =
    typeof hints.devicePixelRatio === 'number' &&
    Number.isFinite(hints.devicePixelRatio) &&
    hints.devicePixelRatio > 0
      ? hints.devicePixelRatio
      : 1;
  const dprCap = memoryHintAvailable && rawMemory <= 2 ? 1.5 : 2;
  const recommendedMaxDpr = Math.max(1, Math.min(dprCap, rawDpr));

  const maxActiveAssetBytes = Math.round(workingSetBudgetBytes * 0.75);
  const transferReservationBytes = Math.min(MAX_TRANSFER_RESERVATION_BYTES, maxActiveAssetBytes);
  const encodedCacheBudgetBytes = Math.round(workingSetBudgetBytes * 0.5);
  const pinnedBudgetBytes = Math.round(workingSetBudgetBytes * 0.5);
  const reportedGpuBudgetBytes =
    typeof hints.reportedGpuBudgetBytes === 'number' &&
    Number.isFinite(hints.reportedGpuBudgetBytes) &&
    hints.reportedGpuBudgetBytes >= 0
      ? Math.floor(hints.reportedGpuBudgetBytes)
      : null;

  return {
    workingSetBudgetBytes,
    decodedBudgetBytes: workingSetBudgetBytes,
    encodedCacheBudgetBytes,
    transferReservationBytes,
    pinnedBudgetBytes,
    reportedGpuBudgetBytes,
    maxActiveAssetBytes,
    maxConcurrentDecodes,
    recommendedMaxTextureSize,
    recommendedMaxDpr,
    memoryHintAvailable,
  };
}

export function buildAdvisoryRuntimePolicy(
  hints: HardwareCapabilityHints = {}
): AdvisoryRuntimePolicy {
  const budget = computeConservativeRuntimeBudget(hints);
  return {
    workingSetBudgetBytes: budget.workingSetBudgetBytes,
    decodedBudgetBytes: budget.decodedBudgetBytes,
    encodedCacheBudgetBytes: budget.encodedCacheBudgetBytes,
    transferReservationBytes: budget.transferReservationBytes,
    pinnedBudgetBytes: budget.pinnedBudgetBytes,
    maxConcurrentDecodes: budget.maxConcurrentDecodes,
    recommendedMaxTextureSize: budget.recommendedMaxTextureSize,
    recommendedMaxDpr: budget.recommendedMaxDpr,
    v2RangeSupported: Boolean(hints.v2RangeSupported),
  };
}

export function evaluateRendererRequirement(options: {
  readonly required?: 'webgl2' | 'webgl' | 'webgpu' | 'canvas2d' | 'none';
  readonly capabilities?: {
    readonly webgl2?: boolean | null;
    readonly webgl?: boolean | null;
    readonly webgpuApi?: boolean | null;
    readonly webgpuAdapter?: boolean | null;
    readonly canvas2d?: boolean | null;
  };
}): RendererSupportStatus {
  const req = options.required ?? 'none';
  if (req === 'none') return 'supported';
  const caps = options.capabilities;
  if (!caps) return 'unknown';

  switch (req) {
    case 'webgl2':
      if (caps.webgl2 === true) return 'supported';
      if (caps.webgl2 === false) return 'unsupported';
      return 'unknown';
    case 'webgl':
      if (caps.webgl2 === true || caps.webgl === true) return 'supported';
      if (caps.webgl === false && (caps.webgl2 === false || caps.webgl2 === undefined)) return 'unsupported';
      return 'unknown';
    case 'webgpu':
      if (caps.webgpuAdapter === true) return 'supported';
      if (caps.webgpuApi === false || caps.webgpuAdapter === false) return 'unsupported';
      return 'unknown';
    case 'canvas2d':
      if (caps.canvas2d === true) return 'supported';
      if (caps.canvas2d === false) return 'unsupported';
      return 'unknown';
  }
}

const KNOWN_BINARY_ASSET_EXT_RE =
  /\.(?:png|jpe?g|webp|gif|avif|svg|ktx2|dds|hdr|exr|glb|gltf|obj|stl|mtl|bin|wav|mp3|ogg|flac|aac|m4a|woff2?|ttf|otf|wgsl|glsl|vert|frag|wasm)$/i;

const retiredAssetMessages: Readonly<Record<string,string>> = {
  getModelData: 'Use await StudyVerseAssets.loadModel(app, path) and call asset.resource.instantiateRenderEntity().',
  fitColorMap: 'Use StudyVerseAssets.loadTexture(app, path) for quality-scaled PlayCanvas textures.',
  loadDds: 'Use StudyVerseAssets.loadTexture(app, path) for DDS textures.',
  loadTextureBitmap: 'Use await StudyVerseAssets.loadTexture(app, path) and dispose the handle when finished.',
  reportTextureSavings: 'Remove this call. StudyVerse measures texture savings during loading.',
  getImageUrl: 'Use await StudyVerseAssets.loadTexture(app, path) for PlayCanvas or await StudyVerseAssets.getObjectUrl(path) for HTML.',
  getGlbBytes: 'Use await StudyVerseAssets.loadModel(app, path) for PlayCanvas or await StudyVerseAssets.readBytes(path) for raw data.',
};

const RETIRED_ASSET_API_RE = new RegExp(
  String.raw`\bStudyVerseAssets\.(${Object.keys(retiredAssetMessages).join('|')})\s*\(`, 'g'
);
const ASSET_API_LITERAL_RE =
  /StudyVerseAssets\.(?:(?:readBytes|readArrayBuffer|readText|readJson|getObjectUrl|getMediaType|getMetadata)\(|(?:loadModel|loadSound|loadTexture)\(\s*[\w$.]+\s*,)\s*(['"])([^'"\\]+)\1/g;

const RELATIVE_BINARY_ASSET_LITERAL_RE = /(['"])(\.?\/?(?:assets|models|textures|audio|fonts|shaders)\/[A-Za-z0-9_./-]+)\1/g;

function getLineNumberAt(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < source.length; i++) {
    if (source[i] === '\n') line++;
  }
  return line;
}

function normalizeCandidateAssetRef(raw: string): string {
  return raw.trim().replace(/^\.\//, '').replace(/^\/+/, '');
}

/**
 * Evaluates working-set size, decoded GPU texture estimates, and explicit local asset
 * path references against the current project asset manifest for IDE Problems/Console.
 * Emits warnings only so valid dynamic asset flows or incomplete drafts remain editable.
 */
export function evaluateProjectResourceDiagnostics(
  files: ReadonlyArray<{ readonly path: string; readonly content: string }>,
  assets: readonly AssetDescriptorEntry[] = [],
  budgetHints: HardwareCapabilityHints = {}
): ResourceBudgetDiagnostic[] {
  const diagnostics: ResourceBudgetDiagnostic[] = [];
  const budget = computeConservativeRuntimeBudget(budgetHints);
  const manifestByPath = new Map<string, AssetDescriptorEntry>();
  let totalEncodedAssetBytes = 0;
  let totalDecodedImageBytes = 0;
  const primaryReportPath =
    assets[0]?.path ?? files[0]?.path ?? 'src/main.js';

  for (const asset of assets) {
    const cleanPath = normalizeCandidateAssetRef(asset.path);
    manifestByPath.set(cleanPath, asset);
    totalEncodedAssetBytes += Math.max(0, asset.byteLength || 0);

    if (
      typeof asset.width === 'number' &&
      typeof asset.height === 'number' &&
      asset.width > 0 &&
      asset.height > 0
    ) {
      if (asset.width > MAX_SAFE_TEXTURE_DIMENSION || asset.height > MAX_SAFE_TEXTURE_DIMENSION) {
        diagnostics.push({
          filePath: asset.path,
          severity: 'warning',
          message: `Texture "${asset.path}" (${asset.width}x${asset.height}) exceeds ${MAX_SAFE_TEXTURE_DIMENSION}px and may exceed constrained GPU limits.`,
        });
      }
      const decodedBytes = estimateImageDecodedBytes(asset.width, asset.height, 4);
      totalDecodedImageBytes += decodedBytes;
      if (decodedBytes > SINGLE_IMAGE_DECODED_WARN_BYTES) {
        diagnostics.push({
          filePath: asset.path,
          severity: 'warning',
          message: `Texture "${asset.path}" estimates ~${(decodedBytes / (1024 * 1024)).toFixed(1)} MiB decoded RGBA in GPU/RAM.`,
        });
      }
    }
  }

  if (totalDecodedImageBytes > PROJECT_DECODED_IMAGE_WARN_BYTES) {
    diagnostics.push({
      filePath: primaryReportPath,
      severity: 'warning',
      message: `Decoded project images estimate ~${(totalDecodedImageBytes / (1024 * 1024)).toFixed(1)} MiB; prefer lazy loading and releasing off-screen textures.`,
    });
  }

  if (totalEncodedAssetBytes > Math.min(budget.workingSetBudgetBytes, PROJECT_ACTIVE_ASSETS_WARN_BYTES)) {
    diagnostics.push({
      filePath: primaryReportPath,
      severity: 'warning',
      message: `Project assets total ${(totalEncodedAssetBytes / (1024 * 1024)).toFixed(1)} MiB; keep active working set bounded by streaming and releasing unused resources.`,
    });
  }

  const seenMissing = new Set<string>();
  for (const file of files) {
    const lower = file.path.toLowerCase();
    if (!lower.endsWith('.js') && !lower.endsWith('.html')) continue;

    for (const match of file.content.matchAll(RETIRED_ASSET_API_RE)) {
      diagnostics.push({
        filePath: file.path,
        severity: 'warning',
        line: getLineNumberAt(file.content, match.index),
        message: retiredAssetMessages[match[1]],
      });
    }
    ASSET_API_LITERAL_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = ASSET_API_LITERAL_RE.exec(file.content)) !== null) {
      const refPath = normalizeCandidateAssetRef(m[2]);
      if (!refPath || refPath.includes('${') || manifestByPath.has(refPath)) continue;
      const key = `${file.path}::${refPath}`;
      if (seenMissing.has(key)) continue;
      seenMissing.add(key);
      diagnostics.push({
        filePath: file.path,
        severity: 'warning',
        line: getLineNumberAt(file.content, m.index),
        message: `Referenced local asset "${refPath}" is not present in the current project asset manifest.`,
      });
    }

    RELATIVE_BINARY_ASSET_LITERAL_RE.lastIndex = 0;
    while ((m = RELATIVE_BINARY_ASSET_LITERAL_RE.exec(file.content)) !== null) {
      const refPath = normalizeCandidateAssetRef(m[2]);
      if (!KNOWN_BINARY_ASSET_EXT_RE.test(refPath) || manifestByPath.has(refPath)) continue;
      const key = `${file.path}::${refPath}`;
      if (seenMissing.has(key)) continue;
      seenMissing.add(key);
      diagnostics.push({
        filePath: file.path,
        severity: 'warning',
        line: getLineNumberAt(file.content, m.index),
        message: `Local asset reference "${refPath}" was not found in the project asset manifest.`,
      });
    }
  }

  return diagnostics;
}
