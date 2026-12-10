// Scoped host-to-guest binary asset transfer broker.
// Must remain strictly decoupled from persistence (SQLite/OPFS) and compilers
// so standalone category host bundles stay lean and isolated.

export const ASSET_BROKER_PROTOCOL_VERSION = 1;
export const DEFAULT_MAX_CONCURRENT_ASSET_REQUESTS = 4;
export const DEFAULT_MAX_BROKER_ASSET_BYTES = 64 * 1024 * 1024;
export const DEFAULT_MAX_BROKER_IN_FLIGHT_BYTES = 64 * 1024 * 1024;
const MAX_TEXT_TRANSFER_BYTES=8*1024*1024;

function canonicalBrokerPath(raw:string):string {
  const path=raw.normalize('NFC');
  if(!path||path.length>240||/[\\:%?#\u0000-\u001f\u007f]/u.test(path)||path.split('/').some(part=>!part||part==='.'||part==='..'||part!==part.trim()))throw Error('Invalid asset path.');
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
  list(): readonly AssetDescriptorEntry[];
  getDescriptor(path: string): AssetDescriptorEntry | null;
  readBytes(path: string, signal?: AbortSignal): Promise<Uint8Array>;
}

export function createMemoryAssetByteSource(
  entries: ReadonlyArray<AssetDescriptorEntry & { readonly bytes: Uint8Array }>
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
  });
}

export interface ScopedAssetBrokerTargetWindow {
  postMessage(message: unknown, targetOrigin: string, transfer?: Transferable[]): void;
}

export interface ScopedAssetBrokerHostBus {
  addEventListener(type: string, listener: (event: MessageEvent) => void): void;
  removeEventListener(type: string, listener: (event: MessageEvent) => void): void;
}

export interface ScopedAssetBrokerOptions {
  readonly getExpectedWindow: () => ScopedAssetBrokerTargetWindow | null;
  readonly token: string;
  readonly source: AssetByteSource;
  readonly isActive?: () => boolean;
  readonly allowedOrigin?: string;
  readonly maxConcurrentRequests?: number;
  readonly maxAssetBytes?: number;
  readonly maxInFlightBytes?: number;
  readonly hostWindow?: ScopedAssetBrokerHostBus;
  readonly onDiagnostic?: (level: 'warn' | 'error', message: string) => void;
}

export interface AttachedScopedAssetBroker {
  readonly activeRequestCount: () => number;
  dispose(): void;
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle || typeof subtle.digest !== 'function') return null;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digestBuffer = await subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digestBuffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

function normalizeExpectedSha256(digest?: string): string | null {
  if (typeof digest !== 'string') return null;
  const trimmed = digest.trim().replace(/^sha256:/i, '').toLowerCase();
  return /^[a-f0-9]{64}$/.test(trimmed) ? trimmed : null;
}

function sendErrorResponse(
  target: ScopedAssetBrokerTargetWindow,
  token: string,
  requestId: string,
  code: string,
  error: string
): void {
  try {
    target.postMessage(
      {
        version: ASSET_BROKER_PROTOCOL_VERSION,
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

  if(!Number.isSafeInteger(maxConcurrentRequests)||maxConcurrentRequests<1||maxConcurrentRequests>DEFAULT_MAX_CONCURRENT_ASSET_REQUESTS||!Number.isSafeInteger(maxAssetBytes)||maxAssetBytes<1||maxAssetBytes>DEFAULT_MAX_BROKER_ASSET_BYTES||!Number.isSafeInteger(maxInFlightBytes)||maxInFlightBytes<1||maxInFlightBytes>DEFAULT_MAX_BROKER_IN_FLIGHT_BYTES)throw Error('Invalid asset transfer budget.');
  let disposed = false;
  let inFlightBytes = 0;
  let diagnosticCount = 0;
  const inFlight = new Map<string, AbortController>();
  const emitDiagnostic = (level: 'warn' | 'error', message: string) => {
    if (!options.onDiagnostic || diagnosticCount >= 50) return;
    diagnosticCount++;
    try {
      options.onDiagnostic(level, message);
    } catch {
      // Diagnostic sinks must not break asset delivery
    }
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
      d.version !== ASSET_BROKER_PROTOCOL_VERSION ||
      d.token !== token
    ) {
      return;
    }

    if (d.type === 'STUDYVERSE_ASSET_CANCEL') {
      const requestId = typeof d.requestId === 'string' ? d.requestId : '';
      const controller = inFlight.get(requestId);
      if (controller) {
        // Keep the slot until the outstanding read settles, even when the backend cannot abort immediately.
        controller.abort();
      }
      return;
    }

    if (d.type === 'STUDYVERSE_ASSET_RELEASE') {
      // Stateless notification accepted cleanly for host telemetry/hooks
      return;
    }

    if (d.type !== 'STUDYVERSE_ASSET_REQUEST') {
      return;
    }

    const requestId = typeof d.requestId === 'string' ? d.requestId.trim() : '';
    const requestedPath = typeof d.path === 'string' ? d.path : '';
    const mode = d.mode === 'text' ? 'text' : d.mode === 'bytes' ? 'bytes' : null;
    if (!requestId || requestId.length > 128) return;
    if (!mode) {
      sendErrorResponse(expectedWindow, token, requestId, 'invalid_mode', 'Unsupported asset request mode.');
      emitDiagnostic('warn', 'Blocked asset request with unsupported mode.');
      return;
    }

    if (!isActive()) {
      sendErrorResponse(expectedWindow, token, requestId, 'inactive', 'Game session is inactive.');
      return;
    }

    if (inFlight.has(requestId)) {
      sendErrorResponse(expectedWindow, token, requestId, 'duplicate_request', 'Duplicate requestId.');
      return;
    }

    if (inFlight.size >= maxConcurrentRequests) {
      const msg = `Concurrent asset request limit (${maxConcurrentRequests}) reached.`;
      sendErrorResponse(expectedWindow, token, requestId, 'backpressure', msg);
      emitDiagnostic('warn', msg);
      return;
    }

    let normalizedPath: string;
    try {
      normalizedPath = canonicalBrokerPath(requestedPath);
    } catch {
      sendErrorResponse(expectedWindow, token, requestId, 'invalid_path', 'Invalid asset path.');
      emitDiagnostic('warn', `Rejected unsafe asset path request: "${requestedPath.slice(0, 120)}".`);
      return;
    }

    const descriptor = source.getDescriptor(normalizedPath);
    if (!descriptor) {
      const msg = `Unknown project asset "${normalizedPath}".`;
      sendErrorResponse(expectedWindow, token, requestId, 'not_found', msg);
      emitDiagnostic('warn', msg);
      return;
    }

    if (
      descriptor.path !== normalizedPath ||
      !Number.isSafeInteger(descriptor.byteLength) ||
      descriptor.byteLength <= 0 ||
      descriptor.byteLength > maxAssetBytes ||
      (mode === 'text' && descriptor.byteLength > MAX_TEXT_TRANSFER_BYTES)
    ) {
      const msg = `Asset "${descriptor.path}" exceeds the active transfer size budget.`;
      sendErrorResponse(expectedWindow, token, requestId, 'too_large', msg);
      emitDiagnostic('warn', msg);
      return;
    }

    if (descriptor.byteLength > maxInFlightBytes - inFlightBytes) {
      const msg = 'Concurrent asset byte budget reached. Load assets in smaller groups.';
      sendErrorResponse(expectedWindow, token, requestId, 'backpressure', msg);
      emitDiagnostic('warn', msg);
      return;
    }
    const abortController = new AbortController();
    inFlight.set(requestId, abortController);
    inFlightBytes += descriptor.byteLength;

    void (async () => {
      try {
        const bytes = await source.readBytes(descriptor.path, abortController.signal);
        if (disposed || abortController.signal.aborted) return;
        const currentExpected = getExpectedWindow();
        if (!currentExpected || currentExpected !== expectedWindow) {
          return;
        }
        if (!isActive()) {
          sendErrorResponse(currentExpected, token, requestId, 'inactive', 'Game session is inactive.');
          return;
        }
        if (!(bytes instanceof Uint8Array) || bytes.byteLength !== descriptor.byteLength) {
          const msg = 'Asset does not match the launched manifest.';
          sendErrorResponse(currentExpected, token, requestId, 'read_failed', msg);
          emitDiagnostic('error', `${msg} (${descriptor.path})`);
          return;
        }
        const expectedDigest = normalizeExpectedSha256(descriptor.digest);
        if (expectedDigest) {
          const actualDigest = await computeSha256Hex(bytes);
          if (disposed || abortController.signal.aborted) return;
          if (actualDigest !== null && actualDigest !== expectedDigest) {
            const msg = `Asset "${descriptor.path}" failed SHA-256 integrity verification.`;
            sendErrorResponse(currentExpected, token, requestId, 'integrity_failed', msg);
            emitDiagnostic('error', msg);
            return;
          }
        }
        if (bytes.byteLength > maxAssetBytes) {
          const msg = `Asset "${descriptor.path}" exceeds maximum transfer limit.`;
          sendErrorResponse(currentExpected, token, requestId, 'too_large', msg);
          emitDiagnostic('warn', msg);
          return;
        }
        if (mode === 'text') {
          const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
          currentExpected.postMessage(
            {
              version: ASSET_BROKER_PROTOCOL_VERSION,
              token,
              type: 'STUDYVERSE_ASSET_RESPONSE',
              requestId,
              path: descriptor.path,
              mimeType: descriptor.mimeType,
              byteLength: bytes.byteLength,
              mode: 'text',
              text,
            },
            '*'
          );
        } else {
          const copy = new Uint8Array(bytes.byteLength);
          copy.set(bytes);
          const buffer = copy.buffer;
          currentExpected.postMessage(
            {
              version: ASSET_BROKER_PROTOCOL_VERSION,
              token,
              type: 'STUDYVERSE_ASSET_RESPONSE',
              requestId,
              path: descriptor.path,
              mimeType: descriptor.mimeType,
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
        if (!currentExpected||currentExpected!==expectedWindow) return;
        sendErrorResponse(
          currentExpected,
          token,
          requestId,
          'read_failed',
          err instanceof Error ? err.message : 'Unable to read asset bytes.'
        );
      } finally {
        if (inFlight.get(requestId) === abortController){inFlight.delete(requestId);inFlightBytes-=descriptor.byteLength;}
      }
    })();
  };

  bus?.addEventListener('message', onMessage);

  return {
    activeRequestCount: () => inFlight.size,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const ctrl of inFlight.values()) {
        ctrl.abort();
      }
      inFlight.clear();
      inFlightBytes=0;
      bus?.removeEventListener('message', onMessage);
    },
  };
}
