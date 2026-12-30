import type { BindAssetStats, ScopedAssetBrokerStats } from './assets/scopedAssetBroker';
import { readWorkload, type WorkloadMetrics } from './workloadMetrics';
import {assetKind, profileAssets, type AssetHeader, type PerformanceInventory} from './performanceInventory';

/**
 * Pure graphics & asset runtime diagnostics, safe player error translation,
 * and strict guest telemetry validation.
 *
 * Host-safe and persistence-free: must not import DOM, React, SQLite/OPFS,
 * compilers, or grading evaluators so standalone host bundles remain isolated.
 */

export const MAX_DIAGNOSTIC_EVENTS = 50;
export const DIAGNOSTIC_METRIC_COALESCE_MS = 1000;
export const MAX_BOUNDED_METRIC_BYTES = 16 * 1024 * 1024 * 1024; // 16 GiB

export type GraphicsErrorCode =
  | 1280
  | 1281
  | 1282
  | 1285
  | 1286
  | 37442
  | 'asset_missing'
  | 'asset_integrity'
  | 'asset_too_large'
  | 'managed_resource_pressure'
  | 'managed_access_changed'
  | 'managed_asset_read_failed'
  | 'capability_unsupported'
  | 'context_restore_failed'
  | 'startup_timeout'
  | 'runtime_interrupted'
  | 'unknown_error';

export type GraphicsDiagnosticStage =
  | 'init'
  | 'compile'
  | 'upload'
  | 'render'
  | 'decode'
  | 'stream'
  | 'recovery'
  | 'teardown';

export type GraphicsDiagnosticSeverity = 'info' | 'warn' | 'error' | 'fatal';

export type RendererKind = 'webgl2' | 'webgpu' | 'unknown';
export type RendererSupportStatus = 'supported' | 'unsupported' | 'unknown';
export type RendererRecoveryStatus = 'none' | 'restoring' | 'restored' | 'failed';
export type LaunchPhaseStatus =
  | 'preparing'
  | 'loading_resources'
  | 'starting'
  | 'active'
  | 'restoring_graphics'
  | 'failed'
  | 'disposed';

export interface StageTimingsMs {
  readonly importMs: number | null;
  readonly validationMs: number | null;
  readonly decodeMs: number | null;
  readonly transferMs: number | null;
  readonly launchMs: number | null;
}

interface CleanupMetrics {
  readonly trackedBytes?: number;
  readonly resourceBudgetBytes?: number;
  readonly memoryPressure?: boolean;
  readonly gpuEvictions?: number;
  readonly gpuEvictedBytes?: number;
  readonly trimmedCacheBytes?: number;
}

export interface GraphicsDiagnosticMetrics extends CleanupMetrics, WorkloadMetrics {
  readonly encodedCachedBytes?: number;
  readonly decodedEstimatedBytes?: number;
  readonly gpuEstimatedBytes?: number | null;
  readonly optimizedTextures?: number;
  readonly avoidedTextureBytes?: number;
  readonly transferReservedBytes?: number;
  readonly pinnedBytes?: number;
  readonly reportedGpuBytes?: number | null;
  readonly cachedResourceCount?: number;
  readonly activeRequests?: number;
  readonly queuedRequests?: number;
  readonly v2RangeSupported?: boolean;
  readonly fps?: number;
  readonly droppedFrames?: number;
  readonly frameIntervalP50Ms?: number | null;
  readonly frameIntervalP95Ms?: number | null;
  readonly worstFrameIntervalMs?: number | null;
  readonly longFrameCount?: number;
  readonly cpuSubmissionMs?: number | null;
  readonly animationMs?: number | null;
  readonly physicsMs?: number | null;
  readonly effectsMs?: number | null;
  readonly renderMs?: number | null;
  readonly gpuElapsedMs?: number | null;
  /** Backing pixels reported by the active graphics device or a legacy canvas. */
  readonly canvasWidth?: number;
  readonly canvasHeight?: number;
  readonly modelCount?: number;
  readonly imageCount?: number;
}

export interface GuestGraphicsDiagnosticPayload {
  readonly code: GraphicsErrorCode;
  readonly stage: GraphicsDiagnosticStage;
  readonly severity: GraphicsDiagnosticSeverity;
  readonly rendererKind?: RendererKind;
  readonly rendererSupport?: RendererSupportStatus;
  readonly recoveryStatus?: RendererRecoveryStatus;
  readonly activeZoneId?: string;
  readonly safeNote?: string;
  readonly metrics?: GraphicsDiagnosticMetrics;
}

export interface RuntimeDiagnosticEvent {
  readonly id: string;
  readonly timestamp: number;
  readonly code: GraphicsErrorCode;
  readonly stage: GraphicsDiagnosticStage;
  readonly severity: GraphicsDiagnosticSeverity;
  readonly summary: string;
}

export interface SafePlayerErrorPresentation {
  readonly code: GraphicsErrorCode;
  readonly title: string;
  readonly message: string;
  readonly remediation: string;
  readonly recoverable: boolean;
}

export interface FrameReport {
  readonly at: number;
  readonly fps: number | null;
  readonly p95: number | null;
  readonly cpu: number | null;
  readonly gpu: number | null;
}

interface RuntimeInventory {
  readonly modelCount?: number;
  readonly imageCount?: number;
  readonly assetProfile?: PerformanceInventory;
}

export interface RuntimeDiagnosticsSnapshot extends CleanupMetrics, WorkloadMetrics {
  readonly frameReport?: FrameReport;
  readonly assetProfile?: PerformanceInventory;
  readonly gpuEstimatedBytes?: number | null;
  readonly optimizedTextures?: number;
  readonly avoidedTextureBytes?: number;
  readonly hasDecodedEstimate?: boolean;
  readonly hasCacheReport?: boolean;
  readonly generation: number;
  readonly launchPhase: LaunchPhaseStatus;
  readonly rendererKind: RendererKind;
  readonly rendererSupport: RendererSupportStatus;
  readonly recoveryStatus: RendererRecoveryStatus;
  readonly activeZoneId: string | null;
  readonly encodedCachedBytes: number;
  readonly decodedEstimatedBytes: number;
  readonly transferReservedBytes: number;
  readonly pinnedBytes: number;
  readonly reportedGpuBytes: number | null;
  readonly cachedResourceCount: number;
  readonly activeRequests: number;
  readonly queuedRequests: number;
  readonly v2RangeSupported: boolean;
  readonly fps: number | null;
  readonly droppedFrames: number;
  readonly frameIntervalP50Ms: number | null;
  readonly frameIntervalP95Ms: number | null;
  readonly worstFrameIntervalMs: number | null;
  readonly longFrameCount: number;
  readonly cpuSubmissionMs: number | null;
  readonly animationMs: number | null;
  readonly physicsMs: number | null;
  readonly effectsMs: number | null;
  readonly renderMs: number | null;
  readonly gpuElapsedMs: number | null;
  readonly canvasWidth?: number | null;
  readonly canvasHeight?: number | null;
  readonly modelCount: number;
  readonly imageCount: number;
  readonly stageTimingsMs: StageTimingsMs;
  readonly lastError: SafePlayerErrorPresentation | null;
  readonly events: readonly RuntimeDiagnosticEvent[];
}

const VALID_STAGES = new Set<GraphicsDiagnosticStage>([
  'init',
  'compile',
  'upload',
  'render',
  'decode',
  'stream',
  'recovery',
  'teardown',
]);

const VALID_SEVERITIES = new Set<GraphicsDiagnosticSeverity>(['info', 'warn', 'error', 'fatal']);
const VALID_RENDERER_KINDS = new Set<RendererKind>(['webgl2', 'webgpu', 'unknown']);
const VALID_SUPPORT = new Set<RendererSupportStatus>(['supported', 'unsupported', 'unknown']);
const VALID_RECOVERY = new Set<RendererRecoveryStatus>(['none', 'restoring', 'restored', 'failed']);

const VALID_STRING_CODES = new Set<GraphicsErrorCode>([
  'asset_missing',
  'asset_integrity',
  'asset_too_large',
  'managed_resource_pressure',
  'managed_access_changed',
  'managed_asset_read_failed',
  'capability_unsupported',
  'context_restore_failed',
  'startup_timeout',
  'runtime_interrupted',
  'unknown_error',
]);

const VALID_NUMERIC_CODES = new Set<number>([1280, 1281, 1282, 1285, 1286, 37442]);

export function formatIecBytes(bytes: number | null | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) {
    return 'Unknown';
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  const kib = bytes / 1024;
  if (kib < 1024) {
    return `${kib >= 100 ? kib.toFixed(0) : kib.toFixed(1)} KiB`;
  }
  const mib = kib / 1024;
  if (mib < 1024) {
    return `${mib >= 100 ? mib.toFixed(0) : mib.toFixed(1)} MiB`;
  }
  const gib = mib / 1024;
  return `${gib.toFixed(2)} GiB`;
}

export function getLaunchPhaseLabel(phase: LaunchPhaseStatus): string {
  switch (phase) {
    case 'preparing':
      return 'Preparing game';
    case 'loading_resources':
      return 'Loading game resources';
    case 'starting':
      return 'Starting game';
    case 'active':
      return 'Running';
    case 'restoring_graphics':
      return 'Restoring graphics';
    case 'failed':
      return 'Unable to start graphics';
    case 'disposed':
      return 'Closed';
  }
}

export function summarizeAssetInventory(
  entries?: readonly AssetHeader[] | null, includeProfile=false
) {
  let modelCount=0, imageCount=0;
  for (const entry of entries ?? []) {
    const kind=assetKind(entry);
    if (kind==='Model') modelCount++;
    if (kind==='Image') imageCount++;
  }
  return {modelCount,imageCount,...(includeProfile ? {assetProfile:profileAssets(entries)} : {})};
}

/**
 * Redacts filenames, asset paths, URLs, shader source lines, and stack frames
 * before displaying any technical or diagnostic text.
 */
export function redactUnsafeDiagnosticDetails(raw: string): string {
  if (typeof raw !== 'string') return '';
  let text = raw
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')
    .replace(/\b(?:blob|https?|data|file):[^\s"'<>)]+/gi, '[resource]')
    .replace(/(?:[A-Za-z]:\\|\/|\.{1,2}\/)[\w./\\-]+/g, '[path]')
    .replace(/\b[\w./-]+\.(?:png|jpe?g|webp|gif|avif|svg|ktx2|dds|hdr|exr|glb|gltf|obj|stl|mtl|bin|wav|mp3|ogg|flac|aac|m4a|woff2?|ttf|otf|wgsl|glsl|vert|frag|wasm|js|ts|jsx|tsx|html|css|json)\b/gi, '[asset]')
    .replace(/\bat\s+[^\n()]*\([^)]*\)/g, '')
    .replace(/\b(?:precision\s+(?:lowp|mediump|highp)|gl_Position|gl_FragColor|@vertex|@fragment|@compute)\b[^;\n]*;?/gi, '[shader]');
  text = text.replace(/\s+/g, ' ').trim();
  if (text.length > 220) {
    return `${text.slice(0, 219)}…`;
  }
  return text;
}

export function normalizeGraphicsErrorCode(rawCode: unknown): GraphicsErrorCode {
  if (typeof rawCode === 'number' && Number.isSafeInteger(rawCode) && VALID_NUMERIC_CODES.has(rawCode)) {
    return rawCode as GraphicsErrorCode;
  }
  if (typeof rawCode === 'string') {
    const trimmed = rawCode.trim();
    const num = Number(trimmed);
    if (Number.isSafeInteger(num) && VALID_NUMERIC_CODES.has(num)) {
      return num as GraphicsErrorCode;
    }
    if (VALID_STRING_CODES.has(trimmed as GraphicsErrorCode)) {
      return trimmed as GraphicsErrorCode;
    }
  }
  return 'unknown_error';
}

export function classifyRawRuntimeErrorCode(rawMessage?: string | null): GraphicsErrorCode {
  const text = String(rawMessage || '').toLowerCase();
  if (!text) return 'unknown_error';
  if(text.includes('managed asset delivery budget exceeded'))return 'managed_resource_pressure';
  if(text.includes('managed game access or installation changed'))return 'managed_access_changed';
  if(text.includes('managed game resource could not be read'))return 'managed_asset_read_failed';
  if (text.includes('game document reloaded unexpectedly')) return 'runtime_interrupted';
  if (text.includes('1282') || text.includes('invalid_operation')) return 1282;
  if (text.includes('1285') || text.includes('out_of_memory') || text.includes('out of memory')) return 1285;
  if (text.includes('1286') || text.includes('invalid_framebuffer_operation')) return 1286;
  if (text.includes('1280') || text.includes('invalid_enum')) return 1280;
  if (text.includes('1281') || text.includes('invalid_value')) return 1281;
  if (text.includes('37442') || text.includes('context_lost') || text.includes('context lost')) return 37442;
  if (text.includes('restore') && text.includes('context')) return 'context_restore_failed';
  if (
    text.includes('too large') ||
    text.includes('budget reached') ||
    text.includes('size limit') ||
    (text.includes('embedded') && (text.includes('dimension') || text.includes('pixel') || text.includes('exceeds') || text.includes('limit') || text.includes('too many')))
  ) {
    return 'asset_too_large';
  }
  if (
    text.includes('sha-256') ||
    text.includes('integrity') ||
    text.includes('corrupt') ||
    text.includes('truncated') ||
    text.includes('malformed') ||
    text.includes('invalid png') ||
    text.includes('invalid jpeg') ||
    text.includes('invalid glb') ||
    text.includes('unsupported image') ||
    text.includes('doctype')
  ) {
    return 'asset_integrity';
  }
  if (text.includes('asset') && (text.includes('not found') || text.includes('unknown') || text.includes('missing'))) {
    return 'asset_missing';
  }
  if (text.includes('webgl2') || text.includes('webgpu') || text.includes('unsupported renderer') || text.includes('not supported in this browser')) {
    return 'capability_unsupported';
  }
  if (text.includes('did not start') || text.includes('timed out')) return 'startup_timeout';
  return 'unknown_error';
}

export function presentPlayerRuntimeFailure(input: {
  readonly code?: unknown;
  readonly rawMessage?: string | null;
}): SafePlayerErrorPresentation {
  const normalizedExplicit = input.code !== undefined ? normalizeGraphicsErrorCode(input.code) : 'unknown_error';
  const code =
    normalizedExplicit !== 'unknown_error'
      ? normalizedExplicit
      : classifyRawRuntimeErrorCode(input.rawMessage);

  switch (code) {
    case 1282:
      return {
        code,
        title: 'Graphics rendering error',
        message: 'Graphics rendering encountered an invalid operation (WebGL 1282). Check texture or upload settings.',
        remediation: 'Verify texture dimensions, row alignment (UNPACK_ALIGNMENT), and shader state before retrying.',
        recoverable: true,
      };
    case 1285:
      return {
        code,
        title: 'Graphics memory limit reached',
        message: 'Graphics memory limit reached (WebGL 1285). Try closing background tabs or retrying.',
        remediation: 'Close background tabs or lower graphics quality before retrying launch.',
        recoverable: true,
      };
    case 1280:
    case 1281:
    case 1286:
      return {
        code,
        title: 'Graphics rendering error',
        message: `Graphics rendering rejected an invalid parameter or target (WebGL ${code}).`,
        remediation: 'Retry launch or inspect console warnings in the Game IDE.',
        recoverable: true,
      };
    case 37442:
      return {
        code,
        title: 'Graphics context interrupted',
        message: 'Graphics context was interrupted by the device or browser.',
        remediation: 'Waiting for graphics recovery, or use Retry launch if recovery does not finish.',
        recoverable: true,
      };
    case 'context_restore_failed':
      return {
        code,
        title: 'Graphics recovery failed',
        message: 'Unable to restore graphics automatically after the display was interrupted.',
        remediation: 'Use Retry launch to start a clean graphics session.',
        recoverable: true,
      };
    case 'asset_missing':
      return {
        code,
        title: 'Missing game asset',
        message: 'A required local asset could not be found in this game package.',
        remediation: 'Check that all required game assets are included and retry launch.',
        recoverable: true,
      };
    case 'asset_integrity':
      return {
        code,
        title: 'Asset verification failed',
        message: 'A local game resource failed integrity verification.',
        remediation: 'Reinstall or re-save the module assets before retrying.',
        recoverable: false,
      };
    case 'managed_resource_pressure':
      return {code,title:'Game resource limit reached',message:'This game requested local resources too quickly and was stopped.',remediation:'Retry the game after closing other demanding apps, or return to the library. Existing saved progress is not reset by this failure.',recoverable:true};
    case 'managed_access_changed':
      return {code,title:'Game access changed',message:'Managed game access or installation changed. Return to the library and reopen the current game.',remediation:'Refresh account access or select the current installation. Do not uninstall or reset saves to resolve access errors.',recoverable:false};
    case 'managed_asset_read_failed':
      return {code,title:'Game resource unavailable',message:'A managed game resource could not be read. The game was stopped.',remediation:'Retry the game or return to the library. If the problem persists, review the installation before changing it.',recoverable:true};
    case 'asset_too_large':
      return {
        code,
        title: 'Resource transfer limit reached',
        message: 'A requested resource exceeded the active offline transfer or memory budget.',
        remediation: 'Use smaller chunks or lower-resolution textures and retry launch.',
        recoverable: true,
      };
    case 'capability_unsupported':
      return {
        code,
        title: 'Required graphics unsupported',
        message: 'This game requires graphics capabilities that are unavailable in this browser or device.',
        remediation: 'Enable hardware WebGL2/WebGPU graphics or use a supported browser, or return to Study Standard.',
        recoverable: false,
      };
    case 'runtime_interrupted':
      return {
        code,
        title: 'Game interrupted',
        message: 'The game document reloaded unexpectedly. Your current game attempt was interrupted.',
        remediation: 'Restart Game or switch to Study Standard. Report repeated interruptions using Runtime Diagnostics.',
        recoverable: true,
      };
    case 'startup_timeout':
      return {
        code,
        title: 'Game startup timed out',
        message: 'The game did not finish starting within the expected time.',
        remediation: 'Retry launch or reduce startup asset preloading.',
        recoverable: true,
      };
    case 'unknown_error':
    default:
      return {
        code: 'unknown_error',
        title: 'Unable to start graphics',
        message: 'The game encountered an unexpected runtime error and could not continue.',
        remediation: 'Retry launch, or return to Study Standard to keep studying.',
        recoverable: true,
      };
  }
}

export function sanitizePlayerRuntimeMessage(rawMessage?: string | null, explicitCode?: unknown): string {
  return presentPlayerRuntimeFailure({ code: explicitCode, rawMessage }).message;
}

function boundMetricInt(value: unknown, max = MAX_BOUNDED_METRIC_BYTES): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined;
  return Math.min(max, Math.floor(value));
}

function boundMetricMs(value: unknown, max = 600_000): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined;
  return Math.round(Math.min(max, value) * 100) / 100;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function validateGuestDiagnosticPayload(
  raw: unknown
): { readonly ok: true; readonly payload: GuestGraphicsDiagnosticPayload } | { readonly ok: false } {
  if (!isPlainRecord(raw)) return { ok: false };

  const stage = typeof raw.stage === 'string' && VALID_STAGES.has(raw.stage as GraphicsDiagnosticStage)
    ? (raw.stage as GraphicsDiagnosticStage)
    : null;
  const severity = typeof raw.severity === 'string' && VALID_SEVERITIES.has(raw.severity as GraphicsDiagnosticSeverity)
    ? (raw.severity as GraphicsDiagnosticSeverity)
    : null;

  if (!stage || !severity) {
    return { ok: false };
  }

  const code = normalizeGraphicsErrorCode(raw.code);
  const rendererKind =
    typeof raw.rendererKind === 'string' && VALID_RENDERER_KINDS.has(raw.rendererKind as RendererKind)
      ? (raw.rendererKind as RendererKind)
      : undefined;
  const rendererSupport =
    typeof raw.rendererSupport === 'string' && VALID_SUPPORT.has(raw.rendererSupport as RendererSupportStatus)
      ? (raw.rendererSupport as RendererSupportStatus)
      : undefined;
  const recoveryStatus =
    typeof raw.recoveryStatus === 'string' && VALID_RECOVERY.has(raw.recoveryStatus as RendererRecoveryStatus)
      ? (raw.recoveryStatus as RendererRecoveryStatus)
      : undefined;

  let activeZoneId: string | undefined;
  if (typeof raw.activeZoneId === 'string') {
    const cleanZone = raw.activeZoneId.trim();
    if (/^[A-Za-z0-9_-]{1,48}$/.test(cleanZone)) {
      activeZoneId = cleanZone;
    }
  }

  const safeNote = typeof raw.safeNote === 'string' ? redactUnsafeDiagnosticDetails(raw.safeNote) : undefined;

  let metrics: GraphicsDiagnosticMetrics | undefined;
  if (raw.metrics !== undefined) {
    if (!isPlainRecord(raw.metrics)) return { ok: false };
    const m = raw.metrics;
    const encodedCachedBytes = boundMetricInt(m.encodedCachedBytes);
    const decodedEstimatedBytes = boundMetricInt(m.decodedEstimatedBytes);
    const transferReservedBytes = boundMetricInt(m.transferReservedBytes);
    const pinnedBytes = boundMetricInt(m.pinnedBytes);
    const trackedBytes = boundMetricInt(m.trackedBytes, Number.MAX_SAFE_INTEGER);
    const resourceBudgetBytes = boundMetricInt(m.resourceBudgetBytes);
    const memoryPressure = typeof m.memoryPressure === 'boolean' ? m.memoryPressure : undefined;
    const gpuEvictions = boundMetricInt(m.gpuEvictions, 1_000_000);
    const gpuEvictedBytes = boundMetricInt(m.gpuEvictedBytes, Number.MAX_SAFE_INTEGER);
    const trimmedCacheBytes = boundMetricInt(m.trimmedCacheBytes, Number.MAX_SAFE_INTEGER);
    const optimizedTextures = boundMetricInt(m.optimizedTextures, 1_000_000);
    const avoidedTextureBytes = boundMetricInt(m.avoidedTextureBytes, Number.MAX_SAFE_INTEGER);
    const gpuEstimatedBytes = m.gpuEstimatedBytes === null ? null : boundMetricInt(m.gpuEstimatedBytes);
    const reportedGpuBytes = m.reportedGpuBytes === null ? null : boundMetricInt(m.reportedGpuBytes);
    const cachedResourceCount = boundMetricInt(m.cachedResourceCount, 100000);
    const activeRequests = boundMetricInt(m.activeRequests, 128);
    const queuedRequests = boundMetricInt(m.queuedRequests, 512);
    const droppedFrames = boundMetricInt(m.droppedFrames, 1_000_000);
    const fps =
      typeof m.fps === 'number' && Number.isFinite(m.fps) && m.fps >= 0 && m.fps <= 500
        ? Math.round(m.fps * 10) / 10
        : undefined;
    const frameIntervalP50Ms =
      m.frameIntervalP50Ms === null ? null : boundMetricMs(m.frameIntervalP50Ms, 10_000);
    const frameIntervalP95Ms =
      m.frameIntervalP95Ms === null ? null : boundMetricMs(m.frameIntervalP95Ms, 10_000);
    const worstFrameIntervalMs =
      m.worstFrameIntervalMs === null ? null : boundMetricMs(m.worstFrameIntervalMs, 60_000);
    const longFrameCount = boundMetricInt(m.longFrameCount, 1_000_000);
    const cpuSubmissionMs =
      m.cpuSubmissionMs === null ? null : boundMetricMs(m.cpuSubmissionMs, 10_000);
    const animationMs = m.animationMs === null ? null : boundMetricMs(m.animationMs, 10_000);
    const physicsMs = m.physicsMs === null ? null : boundMetricMs(m.physicsMs, 10_000);
    const effectsMs = m.effectsMs === null ? null : boundMetricMs(m.effectsMs, 10_000);
    const renderMs = m.renderMs === null ? null : boundMetricMs(m.renderMs, 10_000);
    const gpuElapsedMs = m.gpuElapsedMs === null ? null : boundMetricMs(m.gpuElapsedMs, 10_000);
    const canvasWidth = boundMetricInt(m.canvasWidth, 32768);
    const canvasHeight = boundMetricInt(m.canvasHeight, 32768);
    const modelCount = boundMetricInt(m.modelCount, 100_000);
    const imageCount = boundMetricInt(m.imageCount, 100_000);
    const v2RangeSupported = typeof m.v2RangeSupported === 'boolean' ? m.v2RangeSupported : undefined;
    metrics = {
      ...readWorkload(m),
      ...(encodedCachedBytes !== undefined ? { encodedCachedBytes } : {}),
      ...(decodedEstimatedBytes !== undefined ? { decodedEstimatedBytes } : {}),
      ...(transferReservedBytes !== undefined ? { transferReservedBytes } : {}),
      ...(pinnedBytes !== undefined ? { pinnedBytes } : {}),
      ...(trackedBytes !== undefined ? { trackedBytes } : {}),
      ...(resourceBudgetBytes !== undefined ? { resourceBudgetBytes } : {}),
      ...(memoryPressure !== undefined ? { memoryPressure } : {}),
      ...(gpuEvictions !== undefined ? { gpuEvictions } : {}),
      ...(gpuEvictedBytes !== undefined ? { gpuEvictedBytes } : {}),
      ...(trimmedCacheBytes !== undefined ? { trimmedCacheBytes } : {}),
      ...(optimizedTextures !== undefined ? { optimizedTextures } : {}),
      ...(avoidedTextureBytes !== undefined ? { avoidedTextureBytes } : {}),
      ...(gpuEstimatedBytes !== undefined ? { gpuEstimatedBytes } : {}),
      ...(reportedGpuBytes !== undefined ? { reportedGpuBytes } : {}),
      ...(cachedResourceCount !== undefined ? { cachedResourceCount } : {}),
      ...(activeRequests !== undefined ? { activeRequests } : {}),
      ...(queuedRequests !== undefined ? { queuedRequests } : {}),
      ...(v2RangeSupported !== undefined ? { v2RangeSupported } : {}),
      ...(fps !== undefined ? { fps } : {}),
      ...(droppedFrames !== undefined ? { droppedFrames } : {}),
      ...(frameIntervalP50Ms !== undefined ? { frameIntervalP50Ms } : {}),
      ...(frameIntervalP95Ms !== undefined ? { frameIntervalP95Ms } : {}),
      ...(worstFrameIntervalMs !== undefined ? { worstFrameIntervalMs } : {}),
      ...(longFrameCount !== undefined ? { longFrameCount } : {}),
      ...(cpuSubmissionMs !== undefined ? { cpuSubmissionMs } : {}),
      ...(animationMs !== undefined ? { animationMs } : {}),
      ...(physicsMs !== undefined ? { physicsMs } : {}),
      ...(effectsMs !== undefined ? { effectsMs } : {}),
      ...(renderMs !== undefined ? { renderMs } : {}),
      ...(gpuElapsedMs !== undefined ? { gpuElapsedMs } : {}),
      ...(canvasWidth && canvasHeight ? { canvasWidth,canvasHeight } : {}),
      ...(modelCount !== undefined ? { modelCount } : {}),
      ...(imageCount !== undefined ? { imageCount } : {}),
    };
  }

  return {
    ok: true,
    payload: {
      code,
      stage,
      severity,
      ...(rendererKind ? { rendererKind } : {}),
      ...(rendererSupport ? { rendererSupport } : {}),
      ...(recoveryStatus ? { recoveryStatus } : {}),
      ...(activeZoneId ? { activeZoneId } : {}),
      ...(safeNote ? { safeNote } : {}),
      ...(metrics ? { metrics } : {}),
    },
  };
}

type PlayerStatus = Pick<RuntimeDiagnosticsSnapshot, 'launchPhase' | 'lastError'>;

export interface RuntimeDiagnosticsStore {
  getStatus(): PlayerStatus;
  subscribeStatus(listener: () => void): () => void;
  getSnapshot(): RuntimeDiagnosticsSnapshot;
  reset(generation?: number): void;
  setLaunchPhase(phase: LaunchPhaseStatus): void;
  recordStageTimings(timings: Partial<StageTimingsMs>): void;
  recordResourceInventory(inventory: RuntimeInventory): void;
  bindAssetStats: BindAssetStats;
  recordGuestDiagnostic(payload: GuestGraphicsDiagnosticPayload): void;
  recordHostFailure(input: { readonly code?: unknown; readonly rawMessage?: string | null }): void;
  subscribe(listener: (snapshot: RuntimeDiagnosticsSnapshot) => void, options?: { transfers?: boolean }): () => void;
}

export function createRuntimeDiagnosticsStore(
  nowFn: () => number = () => Date.now()
): RuntimeDiagnosticsStore {
  let state: RuntimeDiagnosticsSnapshot = createEmptySnapshot(0);
  let lastMetricNotifyMs = 0;
  let seq = 1;
  const listeners = new Set<(snapshot: RuntimeDiagnosticsSnapshot) => void>();
  const statusListeners = new Set<() => void>();
  let status: PlayerStatus = {launchPhase: state.launchPhase, lastError: state.lastError};

  let readTransfers: (() => ScopedAssetBrokerStats) | undefined;
  let viewers = 0;
  let sampleTimer: ReturnType<typeof setInterval> | undefined;

  // Poll only for a visible inspector. A paused game can still finish loading
  // without producing frame reports. Menu reads use the same snapshot on demand.
  function sampleTransfers() {
    if (!readTransfers) return state;
    const {activeCount, queuedCount, inFlightBytes, supportsRanges} = readTransfers();
    if (state.activeRequests !== activeCount || state.queuedRequests !== queuedCount ||
        state.transferReservedBytes !== inFlightBytes || state.v2RangeSupported !== supportsRanges) {
      state = {...state, activeRequests: activeCount, queuedRequests: queuedCount,
        transferReservedBytes: inFlightBytes, v2RangeSupported: supportsRanges};
    }
    return state;
  }

  function syncTransferTimer() {
    if (viewers && readTransfers) {
      sampleTimer ??= setInterval(() => {
        const previous = state;
        if (sampleTransfers() !== previous) notify();
      }, DIAGNOSTIC_METRIC_COALESCE_MS);
    } else if (sampleTimer !== undefined) {
      clearInterval(sampleTimer);
      sampleTimer = undefined;
    }
  }

  function createEmptySnapshot(generation: number): RuntimeDiagnosticsSnapshot {
    return {
      generation,
      launchPhase: 'preparing',
      rendererKind: 'unknown',
      rendererSupport: 'unknown',
      recoveryStatus: 'none',
      activeZoneId: null,
      encodedCachedBytes: 0,
      decodedEstimatedBytes: 0,
      transferReservedBytes: 0,
      pinnedBytes: 0,
      reportedGpuBytes: null,
      cachedResourceCount: 0,
      activeRequests: 0,
      queuedRequests: 0,
      v2RangeSupported: false,
      fps: null,
      droppedFrames: 0,
      frameIntervalP50Ms: null,
      frameIntervalP95Ms: null,
      worstFrameIntervalMs: null,
      longFrameCount: 0,
      cpuSubmissionMs: null,
      animationMs: null,
      physicsMs: null,
      effectsMs: null,
      renderMs: null,
      gpuElapsedMs: null,
      canvasWidth: null,canvasHeight: null,
      modelCount: 0,
      imageCount: 0,
      stageTimingsMs: Object.freeze({
        importMs: null,
        validationMs: null,
        decodeMs: null,
        transferMs: null,
        launchMs: null,
      }),
      lastError: null,
      events: [],
    };
  }

  function emit(force = true) {
    const now = nowFn();
    if (!force && now - lastMetricNotifyMs < DIAGNOSTIC_METRIC_COALESCE_MS) {
      return;
    }
    lastMetricNotifyMs = now;
    notify();
  }

  function notify() {
    // Keep a stable snapshot for the player. Detailed frame and transfer
    // reports belong to the overlay, menu or Live Test alone.
    const {launchPhase, lastError} = state;
    if (launchPhase !== status.launchPhase || lastError !== status.lastError) {
      status = {launchPhase, lastError};
      for (const listener of Array.from(statusListeners)) {
        try { listener(); } catch { /* Keep the other observers live. */ }
      }
    }
    if (!listeners.size) return;
    const snap = state;
    for (const listener of Array.from(listeners)) {
      try {
        listener(snap);
      } catch {
        // Diagnostic listeners must never break runtime control
      }
    }
  }

  function appendEvent(event: Omit<RuntimeDiagnosticEvent, 'id' | 'timestamp'>) {
    const nextEvents = [
      ...state.events.slice(-(MAX_DIAGNOSTIC_EVENTS - 1)),
      {
        ...event,
        id: `diag_${state.generation}_${seq++}`,
        timestamp: nowFn(),
      },
    ];
    state = { ...state, events: nextEvents };
  }

  return {
    getStatus: () => status,
    subscribeStatus(listener) {
      statusListeners.add(listener);
      return () => { statusListeners.delete(listener); };
    },
    getSnapshot: sampleTransfers,

    bindAssetStats(read) {
      readTransfers = read;
      syncTransferTimer();
      return () => {
        if (readTransfers !== read) return;
        readTransfers = undefined;
        syncTransferTimer();
        if (state.activeRequests || state.queuedRequests || state.transferReservedBytes) {
          state = {...state, activeRequests: 0, queuedRequests: 0, transferReservedBytes: 0};
          if (viewers) notify();
        }
      };
    },

    reset(generation = state.generation + 1) {
      readTransfers = undefined;
      syncTransferTimer();
      state = createEmptySnapshot(generation);
      lastMetricNotifyMs = 0;
      emit(true);
    },

    setLaunchPhase(launchPhase) {
      if (state.launchPhase === launchPhase) return;
      state = { ...state, launchPhase };
      emit(true);
    },

    recordStageTimings(timings) {
      const nextTimings: StageTimingsMs = Object.freeze({
        importMs:
          timings.importMs === null
            ? null
            : boundMetricMs(timings.importMs) ?? state.stageTimingsMs.importMs,
        validationMs:
          timings.validationMs === null
            ? null
            : boundMetricMs(timings.validationMs) ?? state.stageTimingsMs.validationMs,
        decodeMs:
          timings.decodeMs === null
            ? null
            : boundMetricMs(timings.decodeMs) ?? state.stageTimingsMs.decodeMs,
        transferMs:
          timings.transferMs === null
            ? null
            : boundMetricMs(timings.transferMs) ?? state.stageTimingsMs.transferMs,
        launchMs:
          timings.launchMs === null
            ? null
            : boundMetricMs(timings.launchMs) ?? state.stageTimingsMs.launchMs,
      });
      state = { ...state, stageTimingsMs: nextTimings };
      emit(false);
    },

    recordResourceInventory(inventory) {
      const nextModelCount =
        boundMetricInt(inventory.modelCount, 100_000) ?? state.modelCount;
      const nextImageCount =
        boundMetricInt(inventory.imageCount, 100_000) ?? state.imageCount;
      if (nextModelCount === state.modelCount && nextImageCount === state.imageCount && !inventory.assetProfile) return;
      state = {
        ...state,
        assetProfile: inventory.assetProfile ?? state.assetProfile,
        modelCount: nextModelCount,
        imageCount: nextImageCount,
      };
      emit(false);
    },

    recordGuestDiagnostic(payload) {
      const m = payload.metrics;
      let nextLaunchPhase = state.launchPhase;
      let nextError = state.lastError;
      if (payload.recoveryStatus === 'restoring') {
        nextLaunchPhase = 'restoring_graphics';
      } else if (payload.recoveryStatus === 'restored' && state.launchPhase === 'restoring_graphics') {
        nextLaunchPhase = 'active';
      }

      if (payload.severity === 'error' || payload.severity === 'fatal' || payload.code !== 'unknown_error') {
        if (payload.severity === 'error' || payload.severity === 'fatal') {
          nextError = presentPlayerRuntimeFailure({
            code: payload.code,
            rawMessage: payload.safeNote,
          });
          if (payload.severity === 'fatal') {
            nextLaunchPhase = 'failed';
          }
        }
      }

      // Frame reports are distinct from sticky last-known metrics. A cache
      // notification must never duplicate a frame or fill in missing timing.
      const frameReport = m && (m.fps != null || m.frameIntervalP95Ms != null)
        ? {at:nowFn(),fps:m.fps ?? null,p95:m.frameIntervalP95Ms ?? null,
           cpu:m.cpuSubmissionMs ?? null,gpu:m.gpuElapsedMs ?? null}
        : state.frameReport;
      state = {
        ...state,
        frameReport,
        ...readWorkload(m),
        trackedBytes: m?.trackedBytes ?? state.trackedBytes,
        resourceBudgetBytes: m?.resourceBudgetBytes ?? state.resourceBudgetBytes,
        memoryPressure: m?.memoryPressure ?? state.memoryPressure,
        gpuEvictions: m?.gpuEvictions ?? state.gpuEvictions,
        gpuEvictedBytes: m?.gpuEvictedBytes ?? state.gpuEvictedBytes,
        trimmedCacheBytes: m?.trimmedCacheBytes ?? state.trimmedCacheBytes,
        optimizedTextures: m?.optimizedTextures ?? state.optimizedTextures,
        avoidedTextureBytes: m?.avoidedTextureBytes ?? state.avoidedTextureBytes,
        gpuEstimatedBytes: m?.gpuEstimatedBytes !== undefined ? m.gpuEstimatedBytes : state.gpuEstimatedBytes,
        hasDecodedEstimate: Boolean(state.hasDecodedEstimate || m?.decodedEstimatedBytes !== undefined),
        hasCacheReport: Boolean(state.hasCacheReport || m?.encodedCachedBytes !== undefined),
        launchPhase: nextLaunchPhase,
        rendererKind: payload.rendererKind ?? state.rendererKind,
        rendererSupport: payload.rendererSupport ?? state.rendererSupport,
        recoveryStatus: payload.recoveryStatus ?? state.recoveryStatus,
        activeZoneId: payload.activeZoneId !== undefined ? payload.activeZoneId : state.activeZoneId,
        encodedCachedBytes: m?.encodedCachedBytes ?? state.encodedCachedBytes,
        decodedEstimatedBytes: m?.decodedEstimatedBytes ?? state.decodedEstimatedBytes,
        transferReservedBytes: viewers && readTransfers ? state.transferReservedBytes : m?.transferReservedBytes ?? state.transferReservedBytes,
        pinnedBytes: m?.pinnedBytes ?? state.pinnedBytes,
        reportedGpuBytes:
          m?.reportedGpuBytes !== undefined ? m.reportedGpuBytes : state.reportedGpuBytes,
        cachedResourceCount: m?.cachedResourceCount ?? state.cachedResourceCount,
        activeRequests: viewers && readTransfers ? state.activeRequests : m?.activeRequests ?? state.activeRequests,
        queuedRequests: viewers && readTransfers ? state.queuedRequests : m?.queuedRequests ?? state.queuedRequests,
        v2RangeSupported: viewers && readTransfers ? state.v2RangeSupported : m?.v2RangeSupported ?? state.v2RangeSupported,
        fps: m?.fps !== undefined ? m.fps : state.fps,
        droppedFrames: m?.droppedFrames ?? state.droppedFrames,
        frameIntervalP50Ms:
          m?.frameIntervalP50Ms !== undefined ? m.frameIntervalP50Ms : state.frameIntervalP50Ms,
        frameIntervalP95Ms:
          m?.frameIntervalP95Ms !== undefined ? m.frameIntervalP95Ms : state.frameIntervalP95Ms,
        worstFrameIntervalMs:
          m?.worstFrameIntervalMs !== undefined ? m.worstFrameIntervalMs : state.worstFrameIntervalMs,
        longFrameCount: m?.longFrameCount ?? state.longFrameCount,
        cpuSubmissionMs:
          m?.cpuSubmissionMs !== undefined ? m.cpuSubmissionMs : state.cpuSubmissionMs,
        animationMs:
          m?.animationMs !== undefined ? m.animationMs : state.animationMs,
        physicsMs:
          m?.physicsMs !== undefined ? m.physicsMs : state.physicsMs,
        effectsMs:
          m?.effectsMs !== undefined ? m.effectsMs : state.effectsMs,
        renderMs:
          m?.renderMs !== undefined ? m.renderMs : state.renderMs,
        gpuElapsedMs:
          m?.gpuElapsedMs !== undefined ? m.gpuElapsedMs : state.gpuElapsedMs,
        canvasWidth: m?.canvasWidth ?? state.canvasWidth,
        canvasHeight: m?.canvasHeight ?? state.canvasHeight,
        modelCount: m?.modelCount ?? state.modelCount,
        imageCount: m?.imageCount ?? state.imageCount,
        lastError: nextError,
      };

      const isImportant = payload.severity !== 'info' || Boolean(payload.recoveryStatus && payload.recoveryStatus !== 'none');
      if (isImportant) {
        const presentation = presentPlayerRuntimeFailure({
          code: payload.code,
          rawMessage: payload.safeNote,
        });
        appendEvent({
          code: payload.code,
          stage: payload.stage,
          severity: payload.severity,
          summary: payload.safeNote || presentation.message,
        });
        emit(true);
      } else {
        emit(false);
      }
    },

    recordHostFailure(input) {
      const presentation = presentPlayerRuntimeFailure(input);
      state = {
        ...state,
        launchPhase: 'failed',
        lastError: presentation,
      };
      appendEvent({
        code: presentation.code,
        stage: presentation.code === 'capability_unsupported' ? 'init' : 'render',
        severity: 'error',
        summary: presentation.message,
      });
      emit(true);
    },

    subscribe(listener, {transfers = false} = {}) {
      // Each subscription owns one release even if a consumer reuses a callback.
      const receive = (snapshot: RuntimeDiagnosticsSnapshot) => listener(snapshot);
      listeners.add(receive);
      if (transfers) {
        viewers++;
        syncTransferTimer();
      }
      listener(transfers ? sampleTransfers() : state);
      return () => {
        if (listeners.delete(receive) && transfers) {
          viewers--;
          syncTransferTimer();
        }
      };
    },
  };
}
