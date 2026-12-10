import { FullLibraryBackupSchema } from '../engine/schemas';
import { validateSessionBackupLibrary } from '../engine/runtime/sessionSourceValidation';
import { assertBackupJsonSize, decodeAssetLibraryBackup, type AssetLibraryBackupLimits } from '../engine/runtime/assetLibraryBackup';
import { decodeSaveLibraryBackup } from '../engine/runtime/gameSaveLibraryBackup';
import { assertUniversalBackupSize, decodeUniversalLibraryBackup, UNIVERSAL_LIBRARY_BACKUP_MAX_JSON_BYTES } from '../engine/runtime/universalLibraryBackup';
import {
  BACKUP_ZIP_LIMITS,
  BACKUP_ZIP_VERSION,
  readBackupZipArchive,
  triggerBlobDownload,
  type ZipReadableBlob,
} from '../engine/runtime/offlinePackageArchive';
import { SESSION_ASSET_LIMITS } from '../engine/runtime/sessionAssetInspection.js';
import type { StudyRepository } from '../persistence/repository';
import type { FullLibraryBackup } from '../types/study';

// Backup acceptance limits, not a promise of browser storage capacity.
// Keep the existing 20 MiB backup ceiling, now enforced in actual UTF-8 bytes.
export const LIBRARY_BACKUP_LIMITS: AssetLibraryBackupLimits = Object.freeze({
  maxJsonBytes: 20 * 1024 * 1024,
  maxProjects: 16,
  maxAssets: 64,
  maxAssetBytes: 8 * 1024 * 1024,
  project: Object.freeze({ maxFiles: 4, maxFileBytes: 256 * 1024, maxTotalBytes: 512 * 1024 }),
  sessionProject: SESSION_ASSET_LIMITS.assets,
});

export interface LibraryBackupReview {
  readonly version: 1 | 2 | 3 | 4 | 5;
  readonly format?: 'json' | 'zip';
  readonly studySets: number;
  readonly gameModules: number | null;
  readonly assetProjects: number;
  readonly assetFiles: number;
  readonly gameSaves?: number;
  readonly activityReceipts?: number;
  readonly casObjects?: number;
}

export type PreparedLibraryBackup =
  | {
      readonly kind?: 'json';
      readonly raw: string;
      readonly review: LibraryBackupReview;
    }
  | {
      readonly kind: 'zip';
      readonly file: ZipReadableBlob;
      readonly review: LibraryBackupReview;
    };

function summary(library: FullLibraryBackup, version: 1 | 2 | 3 | 4, assetProjects = 0, assetFiles = 0): LibraryBackupReview {
  return Object.freeze({
    version,
    format: 'json',
    studySets: library.study_sets.length,
    gameModules: library.game_modules?.length || null,
    assetProjects,
    assetFiles,
  });
}

async function inspect(raw: string): Promise<{ review: LibraryBackupReview; library: FullLibraryBackup }> {
  assertUniversalBackupSize(raw);
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw Error('Backup file is not valid JSON.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid backup format.');
  const envelope = value as Record<string, unknown>;
  if (envelope.backup_version === 4) {
    const decoded = await decodeUniversalLibraryBackup(raw, LIBRARY_BACKUP_LIMITS);
    const projects = [...decoded.projects, ...decoded.universalProjects];
    return {
      library: decoded.library,
      review: Object.freeze({
        ...summary(decoded.library, 4, projects.length, projects.reduce((n, p) => n + p.assets.length, 0)),
        gameSaves: decoded.game_saves.length,
        activityReceipts: decoded.activity_receipts.length,
      }),
    };
  }
  assertBackupJsonSize(raw, LIBRARY_BACKUP_LIMITS);
  if (envelope.backup_version === 3) {
    const decoded = await decodeSaveLibraryBackup(raw, LIBRARY_BACKUP_LIMITS);
    return {
      library: decoded.library,
      review: Object.freeze({
        ...summary(decoded.library, 3, decoded.projects.length, decoded.projects.reduce((n, p) => n + p.assets.length, 0)),
        gameSaves: decoded.game_saves.length,
        activityReceipts: decoded.activity_receipts.length,
      }),
    };
  }
  if (envelope.backup_version === 2) {
    const { library, projects } = await decodeAssetLibraryBackup(raw, LIBRARY_BACKUP_LIMITS);
    // Installation of binary projects is device-local. Repository restore
    // normalizes those flags to false even if an incoming backup sets them.
    return { review: summary(library, 2, projects.length, projects.reduce((n, p) => n + p.assets.length, 0)), library };
  }
  if (
    envelope.backup_version !== 1 ||
    Object.hasOwn(envelope, 'game_assets') ||
    Object.hasOwn(envelope, 'library') ||
    Object.hasOwn(envelope, 'game_saves') ||
    Object.hasOwn(envelope, 'activity_receipts')
  ) {
    throw Error('Unsupported or incomplete library backup version.');
  }
  if (
    Array.isArray(envelope.game_modules) &&
    envelope.game_modules.some(
      (m) => m && typeof m === 'object' && ['assets', 'game_assets', 'asset_revision', 'assetRevision'].some((k) => Object.hasOwn(m, k))
    )
  ) {
    throw Error('Version 1 cannot contain binary asset references.');
  }
  const validated = FullLibraryBackupSchema.safeParse(value);
  if (!validated.success) {
    const issue = validated.error.issues[0];
    throw Error('Invalid backup format (' + (issue?.path.join('.') || 'root') + ': ' + (issue?.message ?? 'schema mismatch') + ').');
  }
  const library = validated.data as FullLibraryBackup;
  validateSessionBackupLibrary(library);
  if (library.game_modules?.some((m) => m.game_type === 'study_adventure' || m.game_type === 'independent' || (m.state_version ?? 1) !== 1)) {
    throw Error('Version 1 cannot represent save-bearing game modules.');
  }
  return { review: summary(library, 1), library };
}

async function isZipArchiveHeader(file: Pick<File, 'size' | 'slice'>): Promise<boolean> {
  if (file.size < 4) return false;
  const header = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  return header[0] === 0x50 && header[1] === 0x4b && (header[2] === 0x03 || header[2] === 0x05) && (header[3] === 0x04 || header[3] === 0x06);
}

export async function prepareLibraryBackup(raw: string): Promise<PreparedLibraryBackup> {
  const { review } = await inspect(raw);
  return Object.freeze({ kind: 'json', raw, review });
}

export async function readLibraryBackupFile(file: Pick<File, 'name' | 'size' | 'slice' | 'arrayBuffer'>): Promise<PreparedLibraryBackup> {
  const looksLikeZip = file.name.toLowerCase().endsWith('.zip') || (await isZipArchiveHeader(file));
  if (looksLikeZip) {
    if (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size > BACKUP_ZIP_LIMITS.maxArchiveBytes) {
      throw Error('Backup archive must be a nonempty .studyverse-backup.zip file within size limits.');
    }
    const decoded = await readBackupZipArchive(file);
    const assetProjects = decoded.manifest.legacy_projects.length + decoded.manifest.universal_projects.length;
    const assetFiles =
      decoded.manifest.legacy_projects.reduce((n, p) => n + p.assets.length, 0) +
      decoded.manifest.universal_projects.reduce((n, p) => n + p.entries.length, 0);
    return Object.freeze({
      kind: 'zip',
      file,
      review: Object.freeze({
        version: BACKUP_ZIP_VERSION,
        format: 'zip',
        studySets: decoded.manifest.library.study_sets.length,
        gameModules: decoded.manifest.library.game_modules?.length ?? null,
        assetProjects,
        assetFiles,
        gameSaves: decoded.manifest.game_saves.length,
        activityReceipts: decoded.manifest.activity_receipts.length,
        casObjects: decoded.manifest.cas_objects.length,
      }),
    });
  }
  if (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size > UNIVERSAL_LIBRARY_BACKUP_MAX_JSON_BYTES) {
    throw Error('Backup must be a nonempty JSON file no larger than 96 MiB.');
  }
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength !== file.size) throw Error('Backup bytes changed while reading.');
  let raw: string;
  try {
    raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw Error('Backup is not valid UTF-8.');
  }
  return prepareLibraryBackup(raw);
}

export async function exportLibraryBackupJson(repo: StudyRepository): Promise<string> {
  // Preserve legacy compatibility for ordinary libraries. Never fall back
  // to v1 after a failed v2 export.
  const raw = repo.hasQuotaBackedAssets()
    ? await repo.exportUniversalLibraryBackupJson(LIBRARY_BACKUP_LIMITS)
    : repo.hasSaveBearingRecords()
    ? await repo.exportSaveLibraryBackupJson(LIBRARY_BACKUP_LIMITS)
    : repo.listAssetBearingModuleIds().length
    ? await repo.exportAssetLibraryBackupJson(LIBRARY_BACKUP_LIMITS)
    : JSON.stringify(repo.exportFullBackup());
  await prepareLibraryBackup(raw);
  return raw;
}

export async function exportLibraryBackupArchive(repo: StudyRepository): Promise<Blob> {
  return repo.exportBackupArchiveBlob();
}

export async function restoreReviewedLibraryBackup(repo: StudyRepository, prepared: PreparedLibraryBackup): Promise<LibraryBackupReview> {
  if (prepared.kind === 'zip') {
    const result = await repo.restoreBackupArchiveFile(prepared.file);
    return Object.freeze({
      version: BACKUP_ZIP_VERSION,
      format: 'zip',
      studySets: result.studySets,
      gameModules: result.gameModules,
      assetProjects: result.assetProjects,
      assetFiles: result.assetFiles,
      gameSaves: result.gameSaves,
      activityReceipts: result.activityReceipts,
      casObjects: result.casObjects,
    });
  }
  // Revalidate exact immutable JSON at the write boundary. No mutation
  // during review, and no replacement until the caller confirms.
  const { review, library } = await inspect(prepared.raw);
  if (review.version === 4) await repo.restoreUniversalLibraryBackupJson(prepared.raw, LIBRARY_BACKUP_LIMITS);
  else if (review.version === 3) await repo.restoreSaveLibraryBackupJson(prepared.raw, LIBRARY_BACKUP_LIMITS);
  else if (review.version === 2) await repo.restoreAssetLibraryBackupJson(prepared.raw, LIBRARY_BACKUP_LIMITS);
  else await repo.restoreFullBackup(library, { replaceAssetProjects: review.gameModules !== null });
  return review;
}

export function downloadLibraryBackupJson(raw: string, filename: string): void {
  assertUniversalBackupSize(raw);
  const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  try {
    a.click();
  } finally {
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function downloadLibraryBackupArchive(blob: Blob, filename: string): void {
  triggerBlobDownload(blob, filename);
}
