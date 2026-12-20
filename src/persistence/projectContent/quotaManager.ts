export const DEFAULT_STAGING_RESERVATION_BYTES = 16 * 1024 * 1024;
export const FALLBACK_CONSERVATIVE_MAX_IMPORT_BYTES = 32 * 1024 * 1024;
export const FALLBACK_MAX_FILE_BYTES = 16 * 1024 * 1024;
export const QUOTA_AWARE_MAX_FILE_BYTES = 256 * 1024 * 1024;
export const QUOTA_AWARE_MAX_PROJECT_FILES = 1024;

export interface StorageQuotaSnapshot {
  readonly supported: boolean;
  readonly quotaBytes: number | null;
  readonly usageBytes: number | null;
  readonly persisted: boolean | null;
  readonly reservationBytes: number;
  readonly effectiveAvailableBytes: number | null;
  readonly maxRecommendedFileBytes: number;
  readonly maxRecommendedImportBytes: number;
  readonly source: 'browser_estimate' | 'conservative_fallback';
}

export interface StorageQuotaEstimateOptions {
  readonly reservationBytes?: number;
  readonly estimateFn?: () => Promise<{ quota?: number; usage?: number }>;
  readonly persistedFn?: () => Promise<boolean>;
}

export async function estimateStorageQuota(
  options: StorageQuotaEstimateOptions = {}
): Promise<StorageQuotaSnapshot> {
  const reservationBytes = Math.max(
    0,
    Math.floor(options.reservationBytes ?? DEFAULT_STAGING_RESERVATION_BYTES)
  );
  const storageApi =
    typeof navigator !== 'undefined' && navigator.storage ? navigator.storage : null;

  let persisted: boolean | null = null;
  const persistedFn =
    options.persistedFn ??
    (storageApi && typeof storageApi.persisted === 'function'
      ? () => storageApi.persisted()
      : null);
  if (persistedFn) {
    try {
      persisted = Boolean(await persistedFn());
    } catch {
      persisted = null;
    }
  }

  const estimateFn =
    options.estimateFn ??
    (storageApi && typeof storageApi.estimate === 'function'
      ? () => storageApi.estimate()
      : null);

  if (estimateFn) {
    try {
      const est = await estimateFn();
      const quota = typeof est?.quota === 'number' && Number.isFinite(est.quota) && est.quota >= 0
        ? Math.floor(est.quota)
        : null;
      const usage = typeof est?.usage === 'number' && Number.isFinite(est.usage) && est.usage >= 0
        ? Math.floor(est.usage)
        : null;
      if (quota !== null && usage !== null) {
        const effectiveAvailableBytes = Math.max(0, quota - usage - reservationBytes);
        return Object.freeze({
          supported: true,
          quotaBytes: quota,
          usageBytes: usage,
          persisted,
          reservationBytes,
          effectiveAvailableBytes,
          maxRecommendedFileBytes: Math.min(QUOTA_AWARE_MAX_FILE_BYTES, Math.max(0, effectiveAvailableBytes)),
          maxRecommendedImportBytes: effectiveAvailableBytes,
          source: 'browser_estimate',
        });
      }
    } catch {
      // Fall through to conservative fallback without inventing disk metrics.
    }
  }

  return Object.freeze({
    supported: false,
    quotaBytes: null,
    usageBytes: null,
    persisted,
    reservationBytes,
    effectiveAvailableBytes: null,
    maxRecommendedFileBytes: FALLBACK_MAX_FILE_BYTES,
    maxRecommendedImportBytes: FALLBACK_CONSERVATIVE_MAX_IMPORT_BYTES,
    source: 'conservative_fallback',
  });
}

export async function requestPersistentStorage(
  persistFn?: () => Promise<boolean>
): Promise<{ supported: boolean; persisted: boolean }> {
  const storageApi =
    typeof navigator !== 'undefined' && navigator.storage ? navigator.storage : null;
  const fn =
    persistFn ??
    (storageApi && typeof storageApi.persist === 'function'
      ? () => storageApi.persist()
      : null);
  if (!fn) {
    return { supported: false, persisted: false };
  }
  try {
    const persisted = Boolean(await fn());
    return { supported: true, persisted };
  } catch {
    return { supported: true, persisted: false };
  }
}

export async function assertQuotaForStagedBytes(
  requiredBytes: number,
  options: StorageQuotaEstimateOptions & { existingSnapshot?: StorageQuotaSnapshot } = {}
): Promise<StorageQuotaSnapshot> {
  if (!Number.isFinite(requiredBytes) || requiredBytes < 0) {
    throw new Error('Invalid staged byte size.');
  }
  if (requiredBytes > FALLBACK_CONSERVATIVE_MAX_IMPORT_BYTES && !options.existingSnapshot) {
    const snapshot = await estimateStorageQuota(options);
    return assertQuotaForStagedBytes(requiredBytes, { ...options, existingSnapshot: snapshot });
  }
  const snapshot = options.existingSnapshot ?? (await estimateStorageQuota(options));
  if (snapshot.source === 'browser_estimate' && snapshot.effectiveAvailableBytes !== null) {
    if (requiredBytes > snapshot.effectiveAvailableBytes) {
      throw new Error(
        `Insufficient browser storage quota (${formatBytesCompact(requiredBytes)} needed, ${formatBytesCompact(
          snapshot.effectiveAvailableBytes
        )} available after reserving staging headroom). Remove unused cached assets or export a backup.`
      );
    }
    return snapshot;
  }

  if (requiredBytes > FALLBACK_CONSERVATIVE_MAX_IMPORT_BYTES) {
    throw new Error(
      `Browser storage quota could not be estimated; single staged imports are bounded to ${formatBytesCompact(
        FALLBACK_CONSERVATIVE_MAX_IMPORT_BYTES
      )} until smaller chunks or quota estimates are available.`
    );
  }
  return snapshot;
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const rec = err as { name?: unknown; code?: unknown; message?: unknown };
  if (rec.name === 'QuotaExceededError' || rec.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
    return true;
  }
  if (rec.code === 22 || rec.code === 1014) {
    return true;
  }
  if (typeof rec.message === 'string') {
    return /quota\s*exceeded|disk\s*full|database or disk is full|NS_ERROR_DOM_QUOTA_REACHED/i.test(
      rec.message
    );
  }
  return false;
}

export function normalizeStorageError(err: unknown, context = 'saving local project data'): Error {
  if (isQuotaExceededError(err)) {
    return new Error(
      `Browser storage quota was exceeded while ${context}. Free space by removing unused cached assets or exporting a backup, then retry.`
    );
  }
  return err instanceof Error ? err : new Error(String(err));
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GiB`;
}
