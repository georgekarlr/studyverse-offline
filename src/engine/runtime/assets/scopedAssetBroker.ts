// Scoped host-to-guest binary asset transfer broker.
// Must remain strictly decoupled from persistence (SQLite/OPFS) and compilers
// so standalone category host bundles stay lean and isolated.

import { sha256 } from '@noble/hashes/sha256';
import {ManagedAssetFault,MANAGED_ASSET_FAULT_MESSAGES,type ManagedAssetFaultCode} from './managedAssetFault';

export const ASSET_BROKER_PROTOCOL_VERSION = 1;
export const ASSET_BROKER_RANGE_PROTOCOL_VERSION = 2;
export const DEFAULT_MAX_CONCURRENT_ASSET_REQUESTS = 4;
export const DEFAULT_MAX_BROKER_QUEUE_LENGTH = 16;
export const DEFAULT_MAX_BROKER_ASSET_BYTES = 256 * 1024 * 1024;
export const DEFAULT_MAX_BROKER_IN_FLIGHT_BYTES = 64 * 1024 * 1024;
export const DEFAULT_MAX_BROKER_RANGE_BYTES = 1024 * 1024;
const MAX_TEXT_TRANSFER_BYTES = 8 * 1024 * 1024;

function canonicalBrokerPath(raw: string): string {
  const path = raw.normalize('NFC');
  if (
    !path ||
    path.length > 240 ||
    /[\\:%?#\u0000-\u001f\u007f]/u.test(path) ||
    path.split('/').some((part) => !part || part === '.' || part === '..' || part !== part.trim())
  ) {
    throw Error('Invalid asset path.');
  }
  return path;
}

export interface AssetDescriptorEntry {
  readonly path: string;
  readonly mimeType: string;
  readonly byteLength: number;
  readonly digest?: string;
  readonly mediaType?: string;
  readonly width?: number;
  readonly height?: number;
}

export interface AssetByteSource {
  readonly revision?: string;
  readonly supportsRanges?: boolean;
  /** Optional synchronous last-mile authorization, including after broker hashing. */
  assertDeliveryCurrent?(): void;
  list(): readonly AssetDescriptorEntry[];
  getDescriptor(path: string): AssetDescriptorEntry | null;
  readBytes(path: string, signal?: AbortSignal): Promise<Uint8Array>;
  readRange?(path: string, offset: number, length: number, signal?: AbortSignal): Promise<Uint8Array>;
}

export function createMemoryAssetByteSource(
  entries: ReadonlyArray<AssetDescriptorEntry & { readonly bytes: Uint8Array }>,
  options: { readonly revision?: string; readonly supportsRanges?: boolean } = {}
): AssetByteSource {
  const byPath = new Map<string, { descriptor: AssetDescriptorEntry; bytes: Uint8Array }>();
  const descriptors: AssetDescriptorEntry[] = [];
  for (const entry of entries) {
    const cleanPath = entry.path.trim().replace(/^\/+/, '');
    const desc: AssetDescriptorEntry = Object.freeze({
      path: cleanPath,
      mimeType: entry.mimeType,
      byteLength: entry.bytes.byteLength,
      ...(entry.digest ? { digest: entry.digest } : {}),
      ...(entry.mediaType ? { mediaType: entry.mediaType } : {}),
      ...(entry.width !== undefined ? { width: entry.width } : {}),
      ...(entry.height !== undefined ? { height: entry.height } : {}),
    });
    byPath.set(cleanPath, { descriptor: desc, bytes: Uint8Array.from(entry.bytes) });
    descriptors.push(desc);
  }
  const frozenList = Object.freeze(descriptors);
  return Object.freeze<AssetByteSource>({
    ...(options.revision ? { revision: options.revision } : {}),
    supportsRanges: options.supportsRanges ?? true,
    list: () => frozenList,
    getDescriptor: (path: string) => {
      if (typeof path !== 'string') return null;
      return byPath.get(path.trim().replace(/^\/+/, ''))?.descriptor ?? null;
    },
    async readBytes(path: string, signal?: AbortSignal) {
      if (signal?.aborted) throw new Error('Asset read aborted.');
      const hit = typeof path === 'string' ? byPath.get(path.trim().replace(/^\/+/, '')) : undefined;
      if (!hit) throw new Error(`Asset "${String(path)}" was not found.`);
      return Uint8Array.from(hit.bytes);
    },
    async readRange(path: string, offset: number, length: number, signal?: AbortSignal) {
      if (signal?.aborted) throw new Error('Asset range read aborted.');
      const hit = typeof path === 'string' ? byPath.get(path.trim().replace(/^\/+/, '')) : undefined;
      if (!hit) throw new Error(`Asset "${String(path)}" was not found.`);
      if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length <= 0) {
        throw new Error('Invalid byte range.');
      }
      if (offset > hit.bytes.byteLength - length) {
        throw new Error('Byte range out of bounds.');
      }
      return hit.bytes.slice(offset, offset + length);
    },
  });
}

export interface ScopedAssetBrokerTargetWindow {
  postMessage(message: unknown, targetOrigin: string, transfer?: Transferable[]): void;
}

export interface ScopedAssetBrokerHostBus {
  addEventListener(type: string, listener: (event: MessageEvent) => void): void;
  removeEventListener(type: string, listener: (event: MessageEvent) => void): void;
}

export interface ScopedAssetBrokerStats {
  readonly activeCount: number;
  readonly queuedCount: number;
  readonly inFlightBytes: number;
  readonly supportsRanges: boolean;
}

export interface ScopedAssetBrokerOptions {
  readonly getExpectedWindow: () => ScopedAssetBrokerTargetWindow | null;
  readonly token: string;
  readonly source: AssetByteSource;
  readonly isActive?: () => boolean;
  readonly allowedOrigin?: string;
  readonly maxConcurrentRequests?: number;
  readonly maxQueuedRequests?: number;
  readonly maxAssetBytes?: number;
  readonly maxInFlightBytes?: number;
  readonly hostWindow?: ScopedAssetBrokerHostBus;
  readonly onDiagnostic?: (level: 'warn' | 'error', message: string) => void;
  readonly onManagedFailure?: (code:ManagedAssetFaultCode,message:string)=>void;
  readonly onStatsChange?: (stats: ScopedAssetBrokerStats) => void;
}

export interface AttachedScopedAssetBroker {
  readonly activeRequestCount: () => number;
  readonly getStats: () => ScopedAssetBrokerStats;
  dispose(): void;
  /** Resolve only after delivery is closed and all accepted reads settle. */
  drainDisposed():Promise<void>;
}

interface PendingBrokerJob {
  readonly kind: 'full' | 'range';
  readonly protocolVersion: number;
  readonly requestId: string;
  readonly expectedWindow: ScopedAssetBrokerTargetWindow;
  readonly descriptor: AssetDescriptorEntry;
  readonly mode?: 'text' | 'bytes';
  readonly offset?: number;
  readonly length?: number;
  readonly expectedRevision?: string;
  readonly expectedDigest?: string;
  readonly reservedBytes: number;
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  // Web Crypto can hash the existing owned view without an extra staging copy.
  // The portable bundled hash is a fail-closed fallback for offline contexts.
  const subtle = globalThis.crypto?.subtle;
  if (subtle && bytes.buffer instanceof ArrayBuffer) {
    try {
      const view = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const digest = await subtle.digest('SHA-256', view);
      return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    } catch { /* Fall back to the existing local hash. */ }
  }
  return Array.from(sha256(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

function normalizeExpectedSha256(digest?: string): string | null {
  if (typeof digest !== 'string') return null;
  const trimmed = digest.trim().replace(/^sha256:/i, '').toLowerCase();
  return /^[a-f0-9]{64}$/.test(trimmed) ? trimmed : null;
}

function toSafeTransferableBuffer(bytes: Uint8Array): ArrayBuffer {
  if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength && bytes.buffer instanceof ArrayBuffer) {
    return bytes.buffer;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function sendErrorResponse(
  target: ScopedAssetBrokerTargetWindow,
  token: string,
  version: number,
  requestId: string,
  code: string,
  error: string
): void {
  try {
    target.postMessage(
      {
        version,
        token,
        type: 'STUDYVERSE_ASSET_ERROR',
        requestId,
        code,
        error,
      },
      '*'
    );
  } catch {
    // Frame may already be detached
  }
}

export function attachScopedAssetBroker(
  options: ScopedAssetBrokerOptions
): AttachedScopedAssetBroker {
  const {
    getExpectedWindow,
    token,
    source,
    isActive = () => true,
    allowedOrigin = 'null',
    maxConcurrentRequests = DEFAULT_MAX_CONCURRENT_ASSET_REQUESTS,
    maxQueuedRequests = DEFAULT_MAX_BROKER_QUEUE_LENGTH,
    maxAssetBytes = DEFAULT_MAX_BROKER_ASSET_BYTES,
    maxInFlightBytes = DEFAULT_MAX_BROKER_IN_FLIGHT_BYTES,
    hostWindow,
  } = options;

  const bus: ScopedAssetBrokerHostBus | undefined =
    hostWindow ??
    (typeof window !== 'undefined'
      ? {
          addEventListener: (_type, listener) =>
            window.addEventListener('message', listener as EventListener),
          removeEventListener: (_type, listener) =>
            window.removeEventListener('message', listener as EventListener),
        }
      : undefined);

  if (!token) {
    throw new Error('Scoped asset broker requires a launch token.');
  }

  if (
    !Number.isSafeInteger(maxConcurrentRequests) ||
    maxConcurrentRequests < 1 ||
    maxConcurrentRequests > DEFAULT_MAX_CONCURRENT_ASSET_REQUESTS ||
    !Number.isSafeInteger(maxQueuedRequests) ||
    maxQueuedRequests < 0 ||
    maxQueuedRequests > 64 ||
    !Number.isSafeInteger(maxAssetBytes) ||
    maxAssetBytes < 1 ||
    maxAssetBytes > DEFAULT_MAX_BROKER_ASSET_BYTES ||
    !Number.isSafeInteger(maxInFlightBytes) ||
    maxInFlightBytes < 1 ||
    maxInFlightBytes > DEFAULT_MAX_BROKER_IN_FLIGHT_BYTES
  ) {
    throw Error('Invalid asset transfer budget.');
  }

  let disposed = false;
  let resolveDrain:(()=>void)|undefined;
  const drained=new Promise<void>(resolve=>{resolveDrain=resolve;});
  const notifyDrained=()=>{if(disposed&&inFlight.size===0)resolveDrain?.();};
  let inFlightBytes = 0;
  let diagnosticCount = 0;
  const inFlight = new Map<string, AbortController>();
  const queued: PendingBrokerJob[] = [];
  const supportsRanges = Boolean(source.supportsRanges && typeof source.readRange === 'function');

  const getStatsSnapshot = (): ScopedAssetBrokerStats => ({
    activeCount: inFlight.size,
    queuedCount: queued.length,
    inFlightBytes,
    supportsRanges,
  });

  const emitStats = () => {
    if (!options.onStatsChange) return;
    try {
      options.onStatsChange(getStatsSnapshot());
    } catch {
      // Telemetry callbacks must not interrupt delivery
    }
  };

  const emitDiagnostic = (level: 'warn' | 'error', message: string) => {
    if (!options.onDiagnostic || diagnosticCount >= 50) return;
    diagnosticCount++;
    try {
      options.onDiagnostic(level, message);
    } catch {
      // Diagnostic sinks must not break asset delivery
    }
  };

  const startJob = (job: PendingBrokerJob) => {
    const abortController = new AbortController();
    inFlight.set(job.requestId, abortController);
    inFlightBytes += job.reservedBytes;
    emitStats();

    void (async () => {
      try {
        if (job.kind === 'range') {
          const offset = job.offset ?? 0;
          const length = job.length ?? 0;
          if (!supportsRanges || !source.readRange) {
            const currentExpected = getExpectedWindow();
            if (currentExpected && currentExpected === job.expectedWindow) {
              sendErrorResponse(
                currentExpected,
                token,
                ASSET_BROKER_RANGE_PROTOCOL_VERSION,
                job.requestId,
                'range_unsupported',
                'Verified byte ranges are unavailable for this asset source.'
              );
            }
            return;
          }
          if (job.expectedRevision && job.expectedRevision !== source.revision) {
            const currentExpected = getExpectedWindow();
            if (currentExpected && currentExpected === job.expectedWindow) {
              sendErrorResponse(
                currentExpected,
                token,
                ASSET_BROKER_RANGE_PROTOCOL_VERSION,
                job.requestId,
                'revision_mismatch',
                'Project revision changed while reading an asset range.'
              );
            }
            return;
          }
          const bytes = await source.readRange(job.descriptor.path, offset, length, abortController.signal);
          if (disposed || abortController.signal.aborted) return;
          const currentExpected = getExpectedWindow();
          if (!currentExpected || currentExpected !== job.expectedWindow) return;
          if (!isActive()) {
            sendErrorResponse(currentExpected, token, ASSET_BROKER_RANGE_PROTOCOL_VERSION, job.requestId, 'inactive', 'Game session is inactive.');
            return;
          }
          if (!(bytes instanceof Uint8Array) || bytes.byteLength !== length) {
            const msg = 'Asset byte range does not match the requested size.';
            sendErrorResponse(currentExpected, token, ASSET_BROKER_RANGE_PROTOCOL_VERSION, job.requestId, 'read_failed', msg);
            emitDiagnostic('error', msg);
            return;
          }
          source.assertDeliveryCurrent?.();
          const buffer = toSafeTransferableBuffer(bytes);
          currentExpected.postMessage(
            {
              version: ASSET_BROKER_RANGE_PROTOCOL_VERSION,
              token,
              type: 'STUDYVERSE_ASSET_RANGE_RESPONSE',
              requestId: job.requestId,
              path: job.descriptor.path,
              offset,
              length,
              totalByteLength: job.descriptor.byteLength,
              ...(source.revision ? { revision: source.revision } : {}),
              buffer,
            },
            '*',
            [buffer]
          );
          return;
        }

        const bytes = await source.readBytes(job.descriptor.path, abortController.signal);
        if (disposed || abortController.signal.aborted) return;
        const currentExpected = getExpectedWindow();
        if (!currentExpected || currentExpected !== job.expectedWindow) {
          return;
        }
        if (!isActive()) {
          sendErrorResponse(currentExpected, token, ASSET_BROKER_PROTOCOL_VERSION, job.requestId, 'inactive', 'Game session is inactive.');
          return;
        }
        if (!(bytes instanceof Uint8Array) || bytes.byteLength !== job.descriptor.byteLength) {
          const msg = 'Asset does not match the launched manifest.';
          sendErrorResponse(currentExpected, token, ASSET_BROKER_PROTOCOL_VERSION, job.requestId, 'read_failed', msg);
          emitDiagnostic('error', msg);
          return;
        }
        const expectedDigest = normalizeExpectedSha256(job.descriptor.digest);
        if (job.descriptor.digest !== undefined && !expectedDigest) {
          sendErrorResponse(currentExpected, token, ASSET_BROKER_PROTOCOL_VERSION, job.requestId, 'integrity_failed', 'Asset digest is invalid.');
          return;
        }
        if (expectedDigest) {
          const actualDigest = await computeSha256Hex(bytes);
          if (disposed || abortController.signal.aborted || getExpectedWindow() !== job.expectedWindow) return;
          if (!isActive()) {
            sendErrorResponse(currentExpected, token, ASSET_BROKER_PROTOCOL_VERSION, job.requestId, 'inactive', 'Game session is inactive.');
            return;
          }
          if (actualDigest !== expectedDigest) {
            const msg = 'Asset failed SHA-256 integrity verification.';
            sendErrorResponse(currentExpected, token, ASSET_BROKER_PROTOCOL_VERSION, job.requestId, 'integrity_failed', msg);
            emitDiagnostic('error', msg);
            return;
          }
        }
        if (bytes.byteLength > maxAssetBytes) {
          const msg = 'Asset exceeds maximum transfer limit.';
          sendErrorResponse(currentExpected, token, ASSET_BROKER_PROTOCOL_VERSION, job.requestId, 'too_large', msg);
          emitDiagnostic('warn', msg);
          return;
        }
        if (job.mode === 'text') {
          const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
          source.assertDeliveryCurrent?.();
          currentExpected.postMessage(
            {
              version: ASSET_BROKER_PROTOCOL_VERSION,
              token,
              type: 'STUDYVERSE_ASSET_RESPONSE',
              requestId: job.requestId,
              path: job.descriptor.path,
              mimeType: job.descriptor.mimeType,
              byteLength: bytes.byteLength,
              mode: 'text',
              text,
            },
            '*'
          );
        } else {
          source.assertDeliveryCurrent?.();
          const buffer = toSafeTransferableBuffer(bytes);
          currentExpected.postMessage(
            {
              version: ASSET_BROKER_PROTOCOL_VERSION,
              token,
              type: 'STUDYVERSE_ASSET_RESPONSE',
              requestId: job.requestId,
              path: job.descriptor.path,
              mimeType: job.descriptor.mimeType,
              byteLength: bytes.byteLength,
              mode: 'bytes',
              buffer,
            },
            '*',
            [buffer]
          );
        }
      } catch (err) {
        if (disposed || abortController.signal.aborted) return;
        const currentExpected = getExpectedWindow();
        if (!currentExpected || currentExpected !== job.expectedWindow) return;
        if(err instanceof ManagedAssetFault){
          if(!isActive())return;
          const message=MANAGED_ASSET_FAULT_MESSAGES[err.code];
          sendErrorResponse(currentExpected,token,job.protocolVersion,job.requestId,err.code==='managed_resource_pressure'?'backpressure':err.code==='managed_access_changed'?'inactive':'read_failed',message);
          emitDiagnostic('error',message);
          // Close broker delivery synchronously, before another queued read can start.
          disposed=true;queued.length=0;
          for(const ctrl of inFlight.values())ctrl.abort();
          bus?.removeEventListener('message',onMessage);
          emitStats();
          try{options.onManagedFailure?.(err.code,message);}catch{/* Host recovery must not reopen delivery. */}
          return;
        }
        const msg = err instanceof Error ? err.message : 'Unable to read asset bytes.';
        sendErrorResponse(
          currentExpected,
          token,
          job.protocolVersion,
          job.requestId,
          /range unsupported/i.test(msg) ? 'range_unsupported' : /integrity/i.test(msg) ? 'integrity_failed' : /revision/i.test(msg) ? 'revision_mismatch' : 'read_failed',
          /range unsupported/i.test(msg) ? 'Verified ranges are unavailable for this asset. Use full asset delivery.'
            : /integrity/i.test(msg) ? 'Asset failed integrity verification.'
            : 'Unable to read requested local asset.'
        );
      } finally {
        if (inFlight.get(job.requestId) === abortController) {
          inFlight.delete(job.requestId);
          inFlightBytes = Math.max(0, inFlightBytes - job.reservedBytes);
          pumpQueue();
          emitStats();
          notifyDrained();
        }
      }
    })();
  };

  const pumpQueue = () => {
    if (disposed) return;
    while (inFlight.size < maxConcurrentRequests && queued.length > 0) {
      const next = queued[0];
      if (getExpectedWindow() !== next.expectedWindow) {
        queued.shift();
        continue;
      }
      if (!isActive()) {
        queued.shift();
        sendErrorResponse(next.expectedWindow, token, next.protocolVersion, next.requestId, 'inactive', 'Game session is inactive.');
        continue;
      }
      if (next.reservedBytes > maxInFlightBytes - inFlightBytes) {
        if (inFlight.size === 0) {
          queued.shift();
          sendErrorResponse(next.expectedWindow, token, next.protocolVersion, next.requestId, 'too_large', 'Asset exceeds active transfer memory budget.');
          continue;
        }
        break;
      }
      queued.shift();
      startJob(next);
    }
  };

  const enqueueOrStart = (job: PendingBrokerJob) => {
    if (inFlight.size < maxConcurrentRequests && job.reservedBytes <= maxInFlightBytes - inFlightBytes && queued.length === 0) {
      startJob(job);
      return;
    }
    if (queued.length >= maxQueuedRequests) {
      const msg = 'Asset transfer queue limit reached. Load assets in smaller batches.';
      sendErrorResponse(job.expectedWindow, token, job.protocolVersion, job.requestId, 'backpressure', msg);
      emitDiagnostic('warn', msg);
      return;
    }
    queued.push(job);
    emitStats();
  };

  const onMessage = (event: MessageEvent) => {
    if (disposed) return;
    const expectedWindow = getExpectedWindow();
    const d = event.data as Record<string, unknown> | null;
    if (
      !expectedWindow ||
      event.source !== (expectedWindow as unknown) ||
      (allowedOrigin !== '*' && event.origin !== allowedOrigin) ||
      !d ||
      typeof d !== 'object' ||
      Array.isArray(d) ||
      (d.version !== ASSET_BROKER_PROTOCOL_VERSION && d.version !== ASSET_BROKER_RANGE_PROTOCOL_VERSION) ||
      d.token !== token
    ) {
      return;
    }

    if (d.type === 'STUDYVERSE_ASSET_CANCEL') {
      const requestId = typeof d.requestId === 'string' ? d.requestId.trim() : '';
      if(!requestId||requestId.length>128)return;
      const qIdx = queued.findIndex((item) => item.requestId === requestId);
      if (qIdx >= 0) {
        queued.splice(qIdx, 1);
        pumpQueue();
        emitStats();
        return;
      }
      const controller = inFlight.get(requestId);
      if (controller) {
        // Keep the active slot & byte reservation until the outstanding read settles.
        controller.abort();
      }
      return;
    }

    if (d.type === 'STUDYVERSE_ASSET_RELEASE') {
      return;
    }

    if (d.type === 'STUDYVERSE_ASSET_RANGE_REQUEST' && d.version === ASSET_BROKER_RANGE_PROTOCOL_VERSION) {
      const requestId = typeof d.requestId === 'string' ? d.requestId.trim() : '';
      const requestedPath = typeof d.path === 'string' ? d.path : '';
      const offset = typeof d.offset === 'number' ? d.offset : -1;
      const length = typeof d.length === 'number' ? d.length : -1;
      const expectedRevision = typeof d.expectedRevision === 'string' ? d.expectedRevision.trim() : undefined;
      if (!requestId || requestId.length > 128) return;
      if (!isActive()) {
        sendErrorResponse(expectedWindow, token, ASSET_BROKER_RANGE_PROTOCOL_VERSION, requestId, 'inactive', 'Game session is inactive.');
        return;
      }
      if (!supportsRanges || !source.readRange) {
        sendErrorResponse(
          expectedWindow,
          token,
          ASSET_BROKER_RANGE_PROTOCOL_VERSION,
          requestId,
          'range_unsupported',
          'Verified byte ranges are unavailable for this asset source.'
        );
        return;
      }
      if (inFlight.has(requestId) || queued.some((item) => item.requestId === requestId)) {
        sendErrorResponse(expectedWindow, token, ASSET_BROKER_RANGE_PROTOCOL_VERSION, requestId, 'duplicate_request', 'Duplicate requestId.');
        return;
      }
      let normalizedPath: string;
      try {
        normalizedPath = canonicalBrokerPath(requestedPath);
      } catch {
        sendErrorResponse(expectedWindow, token, ASSET_BROKER_RANGE_PROTOCOL_VERSION, requestId, 'invalid_path', 'Invalid asset path.');
        emitDiagnostic('warn', 'Rejected unsafe asset path range request.');
        return;
      }
      const descriptor = source.getDescriptor(normalizedPath);
      if (!descriptor) {
        sendErrorResponse(expectedWindow, token, ASSET_BROKER_RANGE_PROTOCOL_VERSION, requestId, 'not_found', 'Unknown project asset.');
        emitDiagnostic('warn', 'Blocked range request for missing project asset.');
        return;
      }
      if (
        descriptor.path !== normalizedPath ||
        !Number.isSafeInteger(descriptor.byteLength) ||
        descriptor.byteLength <= 0 ||
        descriptor.byteLength > maxAssetBytes ||
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        !Number.isSafeInteger(length) ||
        length <= 0 ||
        length > maxInFlightBytes ||
        length > DEFAULT_MAX_BROKER_RANGE_BYTES ||
        offset > descriptor.byteLength - length
      ) {
        sendErrorResponse(expectedWindow, token, ASSET_BROKER_RANGE_PROTOCOL_VERSION, requestId, 'invalid_range', 'Asset byte range is invalid or exceeds limits.');
        emitDiagnostic('warn', 'Rejected out-of-bounds asset range request.');
        return;
      }
      enqueueOrStart({
        kind: 'range',
        protocolVersion: ASSET_BROKER_RANGE_PROTOCOL_VERSION,
        requestId,
        expectedWindow,
        descriptor,
        offset,
        length,
        expectedRevision,
        reservedBytes: length,
      });
      return;
    }

    if (d.type !== 'STUDYVERSE_ASSET_REQUEST' || d.version !== ASSET_BROKER_PROTOCOL_VERSION) {
      return;
    }

    const requestId = typeof d.requestId === 'string' ? d.requestId.trim() : '';
    const requestedPath = typeof d.path === 'string' ? d.path : '';
    const mode = d.mode === 'text' ? 'text' : d.mode === 'bytes' ? 'bytes' : null;
    if (!requestId || requestId.length > 128) return;
    if (!mode) {
      sendErrorResponse(expectedWindow, token, ASSET_BROKER_PROTOCOL_VERSION, requestId, 'invalid_mode', 'Unsupported asset request mode.');
      emitDiagnostic('warn', 'Blocked asset request with unsupported mode.');
      return;
    }

    if (!isActive()) {
      sendErrorResponse(expectedWindow, token, ASSET_BROKER_PROTOCOL_VERSION, requestId, 'inactive', 'Game session is inactive.');
      return;
    }

    if (inFlight.has(requestId) || queued.some((item) => item.requestId === requestId)) {
      sendErrorResponse(expectedWindow, token, ASSET_BROKER_PROTOCOL_VERSION, requestId, 'duplicate_request', 'Duplicate requestId.');
      return;
    }

    let normalizedPath: string;
    try {
      normalizedPath = canonicalBrokerPath(requestedPath);
    } catch {
      sendErrorResponse(expectedWindow, token, ASSET_BROKER_PROTOCOL_VERSION, requestId, 'invalid_path', 'Invalid asset path.');
      emitDiagnostic('warn', 'Rejected unsafe asset path request.');
      return;
    }

    const descriptor = source.getDescriptor(normalizedPath);
    if (!descriptor) {
      const msg = 'Unknown project asset.';
      sendErrorResponse(expectedWindow, token, ASSET_BROKER_PROTOCOL_VERSION, requestId, 'not_found', msg);
      emitDiagnostic('warn', 'Blocked request for missing project asset.');
      return;
    }

    if (
      descriptor.path !== normalizedPath ||
      !Number.isSafeInteger(descriptor.byteLength) ||
      descriptor.byteLength <= 0 ||
      descriptor.byteLength > maxAssetBytes ||
      (mode === 'text' && descriptor.byteLength > MAX_TEXT_TRANSFER_BYTES)
    ) {
      const msg = 'Asset exceeds the active transfer size budget.';
      sendErrorResponse(expectedWindow, token, ASSET_BROKER_PROTOCOL_VERSION, requestId, 'too_large', msg);
      emitDiagnostic('warn', msg);
      return;
    }

    if (descriptor.byteLength > maxInFlightBytes) {
      const msg = 'Asset exceeds active transfer byte budget.';
      sendErrorResponse(expectedWindow, token, ASSET_BROKER_PROTOCOL_VERSION, requestId, 'too_large', msg);
      emitDiagnostic('warn', msg);
      return;
    }

    enqueueOrStart({
      kind: 'full',
      protocolVersion: ASSET_BROKER_PROTOCOL_VERSION,
      requestId,
      expectedWindow,
      descriptor,
      mode,
      reservedBytes: descriptor.byteLength,
    });
  };

  bus?.addEventListener('message', onMessage);

  return {
    activeRequestCount: () => inFlight.size,
    getStats: getStatsSnapshot,
    drainDisposed:()=>drained,
    dispose() {
      if (disposed) return;
      disposed = true;
      queued.length = 0;
      for (const ctrl of inFlight.values()) {
        ctrl.abort();
      }
      // Outstanding reads retain their reservations until their finally blocks.
      bus?.removeEventListener('message', onMessage);
      emitStats();
      notifyDrained();
    },
  };
}
