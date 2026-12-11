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
  | 'capability_unsupported'
  | 'context_creation_failed'
  | 'context_restore_failed'
  | 'startup_timeout'
  | 'runtime_interrupted'
  | 'runtime_script_error'
  | 'runtime_compile_error'
  | 'shader_compile_failed'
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

export type RendererKind = 'webgl2' | 'webgl' | 'webgpu' | 'canvas2d' | 'unknown';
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

export interface GraphicsDiagnosticMetrics {
  readonly encodedCachedBytes?: number;
  readonly decodedEstimatedBytes?: number;
  readonly transferReservedBytes?: number;
  readonly pinnedBytes?: number;
  readonly reportedGpuBytes?: number | null;
  readonly cachedResourceCount?: number;
  readonly activeRequests?: number;
  readonly queuedRequests?: number;
  readonly v2RangeSupported?: boolean;
  readonly fps?: number;
  readonly droppedFrames?: number;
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

export interface RuntimeDiagnosticsSnapshot {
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
const VALID_RENDERER_KINDS = new Set<RendererKind>(['webgl2', 'webgl', 'webgpu', 'canvas2d', 'unknown']);
const VALID_SUPPORT = new Set<RendererSupportStatus>(['supported', 'unsupported', 'unknown']);
const VALID_RECOVERY = new Set<RendererRecoveryStatus>(['none', 'restoring', 'restored', 'failed']);

const VALID_STRING_CODES = new Set<GraphicsErrorCode>([
  'asset_missing',
  'asset_integrity',
  'asset_too_large',
  'capability_unsupported',
  'context_creation_failed',
  'context_restore_failed',
  'startup_timeout',
  'runtime_interrupted',
  'runtime_script_error',
  'runtime_compile_error',
  'shader_compile_failed',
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
  if (text.includes('game document reloaded unexpectedly')) return 'runtime_interrupted';
  if (text.includes('webgl 2 context creation failed')) return 'context_creation_failed';
  if (text.includes('1282') || text.includes('invalid_operation')) return 1282;
  if (text.includes('1285') || text.includes('out_of_memory') || text.includes('out of memory')) return 1285;
  if (text.includes('1286') || text.includes('invalid_framebuffer_operation')) return 1286;
  if (text.includes('1280') || text.includes('invalid_enum')) return 1280;
  if (text.includes('1281') || text.includes('invalid_value')) return 1281;
  if (text.includes('37442') || text.includes('context_lost') || text.includes('context lost')) return 37442;
  if (text.includes('restore') && text.includes('context')) return 'context_restore_failed';
  if (text.includes('sha-256') || text.includes('integrity') || text.includes('corrupt')) return 'asset_integrity';
  if (text.includes('too large') || text.includes('budget reached') || text.includes('size limit')) return 'asset_too_large';
  if (text.includes('asset') && (text.includes('not found') || text.includes('unknown') || text.includes('missing'))) {
    return 'asset_missing';
  }
  if (text.includes('webgl2') || text.includes('webgpu') || text.includes('unsupported renderer') || text.includes('not supported in this browser')) {
    return 'capability_unsupported';
  }
  if (text.includes('did not start') || text.includes('timed out')) return 'startup_timeout';
  if (text.includes('graphics shader setup failed')) return 'shader_compile_failed';
  if (text.includes('syntaxerror:') || text.includes('unexpected token')) return 'runtime_compile_error';
  if (/\b(?:referenceerror|typeerror|rangeerror):/.test(text) || /\bis not (?:a function|defined)\b|cannot read properties of/.test(text)) return 'runtime_script_error';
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
    case 'asset_too_large':
      return {
        code,
        title: 'Resource transfer limit reached',
        message: 'A requested resource exceeded the active offline transfer or memory budget.',
        remediation: 'Use smaller chunks or lower-resolution textures and retry launch.',
        recoverable: true,
      };
    case 'context_creation_failed':
      return {code, title: 'Unable to open WebGL 2 context', message: 'The browser could not create a graphics context even with reduced settings. This does not establish that the device is permanently incompatible.', remediation: 'Close other graphics-heavy tabs, retry launch, or return to Study Standard. Check browser GPU diagnostics if this persists.', recoverable: true};
    case 'capability_unsupported':
      return {
        code,
        title: 'Required graphics unsupported',
        message: 'This game requires graphics capabilities that are unavailable in this browser or device.',
        remediation: 'Enable hardware WebGL2/WebGPU graphics or use a supported browser, or return to Study Standard.',
        recoverable: false,
      };
    case 'startup_timeout':
      return {
        code,
        title: 'Game startup timed out',
        message: 'The game did not finish starting within the expected time.',
        remediation: 'Retry launch or reduce startup asset preloading.',
        recoverable: true,
      };
    case 'runtime_compile_error':
      return {code, title: 'Game code could not start', message: 'The game source could not be compiled or loaded.', remediation: 'Update or re-import the complete game and check the IDE Problems or Console before retrying.', recoverable: true};
    case 'runtime_script_error':
      return {code, title: 'Game script error', message: 'A game script could not complete an operation.', remediation: 'Update the game and StudyVerse, then retry. Check the IDE Console if the problem persists.', recoverable: true};
    case 'shader_compile_failed':
      return {code, title: 'Graphics shader setup failed', message: 'The graphics program could not be created on this device.', remediation: 'Retry on a compatible WebGL 2 browser, or return to Study Standard.', recoverable: true};
    case 'runtime_interrupted':
      return {
        code,
        title: 'Game interrupted',
        message: 'The game document reloaded unexpectedly. Your current question was not automatically submitted.',
        remediation: 'Restart Game to retry this question, or switch to Study Standard.',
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
    const reportedGpuBytes = m.reportedGpuBytes === null ? null : boundMetricInt(m.reportedGpuBytes);
    const cachedResourceCount = boundMetricInt(m.cachedResourceCount, 100000);
    const activeRequests = boundMetricInt(m.activeRequests, 128);
    const queuedRequests = boundMetricInt(m.queuedRequests, 512);
    const droppedFrames = boundMetricInt(m.droppedFrames, 1_000_000);
    const fps =
      typeof m.fps === 'number' && Number.isFinite(m.fps) && m.fps >= 0 && m.fps <= 500
        ? Math.round(m.fps * 10) / 10
        : undefined;
    const v2RangeSupported = typeof m.v2RangeSupported === 'boolean' ? m.v2RangeSupported : undefined;
    metrics = {
      ...(encodedCachedBytes !== undefined ? { encodedCachedBytes } : {}),
      ...(decodedEstimatedBytes !== undefined ? { decodedEstimatedBytes } : {}),
      ...(transferReservedBytes !== undefined ? { transferReservedBytes } : {}),
      ...(pinnedBytes !== undefined ? { pinnedBytes } : {}),
      ...(reportedGpuBytes !== undefined ? { reportedGpuBytes } : {}),
      ...(cachedResourceCount !== undefined ? { cachedResourceCount } : {}),
      ...(activeRequests !== undefined ? { activeRequests } : {}),
      ...(queuedRequests !== undefined ? { queuedRequests } : {}),
      ...(v2RangeSupported !== undefined ? { v2RangeSupported } : {}),
      ...(fps !== undefined ? { fps } : {}),
      ...(droppedFrames !== undefined ? { droppedFrames } : {}),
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

export interface RuntimeDiagnosticsStore {
  getSnapshot(): RuntimeDiagnosticsSnapshot;
  reset(generation?: number): void;
  setLaunchPhase(phase: LaunchPhaseStatus): void;
  updateBrokerStats(stats: {
    readonly activeRequests: number;
    readonly queuedRequests: number;
    readonly reservedBytes: number;
    readonly v2RangeSupported?: boolean;
  }): void;
  recordGuestDiagnostic(payload: GuestGraphicsDiagnosticPayload): void;
  recordHostFailure(input: { readonly code?: unknown; readonly rawMessage?: string | null }): void;
  subscribe(listener: (snapshot: RuntimeDiagnosticsSnapshot) => void): () => void;
}

export function createRuntimeDiagnosticsStore(
  nowFn: () => number = () => Date.now()
): RuntimeDiagnosticsStore {
  let state: RuntimeDiagnosticsSnapshot = createEmptySnapshot(0);
  let lastMetricNotifyMs = 0;
  let seq = 1;
  const listeners = new Set<(snapshot: RuntimeDiagnosticsSnapshot) => void>();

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
    getSnapshot: () => state,

    reset(generation = state.generation + 1) {
      state = createEmptySnapshot(generation);
      lastMetricNotifyMs = 0;
      emit(true);
    },

    setLaunchPhase(launchPhase) {
      if (state.launchPhase === launchPhase) return;
      state = { ...state, launchPhase };
      emit(true);
    },

    updateBrokerStats(stats) {
      state = {
        ...state,
        activeRequests: Math.max(0, stats.activeRequests),
        queuedRequests: Math.max(0, stats.queuedRequests),
        transferReservedBytes: Math.max(0, stats.reservedBytes),
        v2RangeSupported:
          stats.v2RangeSupported !== undefined ? stats.v2RangeSupported : state.v2RangeSupported,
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

      state = {
        ...state,
        launchPhase: nextLaunchPhase,
        rendererKind: payload.rendererKind ?? state.rendererKind,
        rendererSupport: payload.rendererSupport ?? state.rendererSupport,
        recoveryStatus: payload.recoveryStatus ?? state.recoveryStatus,
        activeZoneId: payload.activeZoneId !== undefined ? payload.activeZoneId : state.activeZoneId,
        encodedCachedBytes: m?.encodedCachedBytes ?? state.encodedCachedBytes,
        decodedEstimatedBytes: m?.decodedEstimatedBytes ?? state.decodedEstimatedBytes,
        transferReservedBytes: m?.transferReservedBytes ?? state.transferReservedBytes,
        pinnedBytes: m?.pinnedBytes ?? state.pinnedBytes,
        reportedGpuBytes:
          m?.reportedGpuBytes !== undefined ? m.reportedGpuBytes : state.reportedGpuBytes,
        cachedResourceCount: m?.cachedResourceCount ?? state.cachedResourceCount,
        activeRequests: m?.activeRequests ?? state.activeRequests,
        queuedRequests: m?.queuedRequests ?? state.queuedRequests,
        v2RangeSupported: m?.v2RangeSupported ?? state.v2RangeSupported,
        fps: m?.fps !== undefined ? m.fps : state.fps,
        droppedFrames: m?.droppedFrames ?? state.droppedFrames,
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
        stage: presentation.code === 'runtime_compile_error' || presentation.code === 'shader_compile_failed' ? 'compile' : presentation.code === 'capability_unsupported' || presentation.code === 'context_creation_failed' || presentation.code === 'runtime_interrupted' ? 'init' : 'render',
        severity: 'error',
        summary: presentation.message,
      });
      emit(true);
    },

    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
