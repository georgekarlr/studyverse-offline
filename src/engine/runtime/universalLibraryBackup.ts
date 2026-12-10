import {
  assertBackupJsonSize,
  type AssetLibraryBackupLimits,
  type AssetBackupProject,
  type RestoredAssetProject,
} from './assetLibraryBackup';
import { canonicalizeAssetPath } from './assets/assetFormatRegistry';
import {
  prepareUniversalProjectAssets,
  UNIVERSAL_PROJECT_DRAFT_BUDGET,
  type UniversalDraftAsset,
} from './assets/universalSessionDraft';
import {
  decodeSaveLibraryBackup,
  type DecodedSaveLibraryBackup,
  type SaveLibraryBackup,
} from './gameSaveLibraryBackup';
import type { StoredGameModuleRecord } from '../../types/study';

// Bounded JSON v4 transfer (still useful for text-only/small JSON tools). Larger quota-backed libraries use .studyverse-backup.zip (v5).
export const UNIVERSAL_LIBRARY_BACKUP_MAX_JSON_BYTES = 96 * 1024 * 1024;
export const UNIVERSAL_LIBRARY_BACKUP_MAX_ASSET_BYTES = 64 * 1024 * 1024;
const MAX_PROJECTS = 32;
const MAX_ASSETS = 512;

export interface UniversalBackupAssetEntry {
  readonly path: string;
  readonly mimeType: string;
  readonly byteLength: number;
  readonly sha256: string;
  readonly dataBase64: string;
  readonly width?: number;
  readonly height?: number;
}

export interface UniversalBackupProjectPayload {
  readonly moduleId: string;
  readonly entries: readonly UniversalBackupAssetEntry[];
}

export interface UniversalRestoredProject {
  readonly moduleId: string;
  readonly assets: readonly UniversalDraftAsset[];
}

export interface UniversalLibraryBackup extends Omit<SaveLibraryBackup, 'backup_version'> {
  readonly backup_version: 4;
  readonly universal_assets: readonly (UniversalBackupProjectPayload | AssetBackupProject)[];
}

export interface DecodedUniversalLibraryBackup extends DecodedSaveLibraryBackup {
  readonly universalProjects: readonly UniversalRestoredProject[];
}

function exact(v: unknown, keys: readonly string[]): v is Record<string, unknown> {
  return (
    !!v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    Object.keys(v).length === keys.length &&
    keys.every((k) => Object.hasOwn(v, k))
  );
}

function encodeBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)));
  }
  return btoa(chunks.join(''));
}

export function assertUniversalBackupSize(raw: string): void {
  if (
    raw.length > UNIVERSAL_LIBRARY_BACKUP_MAX_JSON_BYTES ||
    new TextEncoder().encode(raw).byteLength > UNIVERSAL_LIBRARY_BACKUP_MAX_JSON_BYTES
  ) {
    throw Error(
      'Universal JSON backup exceeds the 96 MiB limit. Export a .studyverse-backup.zip archive instead.',
    );
  }
}

function sourcePaths(mod: StoredGameModuleRecord): string[] {
  if (
    (mod.game_type !== 'standard_study' &&
      mod.game_type !== 'study_session' &&
      mod.game_type !== 'study_adventure' &&
      mod.game_type !== 'independent') ||
    mod.framework !== 'vanilla' ||
    mod.is_builtin ||
    mod.is_compiled_app ||
    mod.portable_package !== undefined ||
    mod.compiled_html !== undefined ||
    !mod.files?.length ||
    !mod.entry_file
  ) {
    throw Error('Quota-backed backup requires editable Vanilla JavaScript projects.');
  }
  return [...mod.files.map((f) => f.path), mod.entry_file];
}

export async function encodeUniversalBackupProject(
  project: { readonly moduleId: string; readonly assets: readonly UniversalDraftAsset[] },
  mod: StoredGameModuleRecord,
): Promise<UniversalBackupProjectPayload> {
  sourcePaths(mod);
  const entries: UniversalBackupAssetEntry[] = project.assets.map((asset) =>
    Object.freeze({
      path: asset.descriptor.path,
      mimeType: asset.descriptor.mimeType,
      byteLength: asset.descriptor.byteLength,
      sha256: asset.descriptor.sha256,
      dataBase64: encodeBase64(asset.bytes),
      ...(asset.descriptor.width !== undefined ? { width: asset.descriptor.width } : {}),
      ...(asset.descriptor.height !== undefined ? { height: asset.descriptor.height } : {}),
    }),
  );
  return Object.freeze({ moduleId: project.moduleId, entries: Object.freeze(entries) });
}

export async function decodeUniversalLibraryBackup(
  raw: string,
  legacyLimits: AssetLibraryBackupLimits,
): Promise<DecodedUniversalLibraryBackup> {
  assertUniversalBackupSize(raw);
  const parsed: unknown = JSON.parse(raw);
  if (
    !exact(parsed, [
      'backup_version',
      'app',
      'library',
      'game_assets',
      'game_saves',
      'activity_receipts',
      'universal_assets',
    ]) ||
    parsed.backup_version !== 4 ||
    parsed.app !== 'StudyVerse Offline' ||
    !Array.isArray(parsed.universal_assets) ||
    parsed.universal_assets.length > MAX_PROJECTS
  ) {
    throw Error('Invalid version 4 library backup.');
  }
  const legacyRaw = JSON.stringify({
    backup_version: 3,
    app: parsed.app,
    library: parsed.library,
    game_assets: parsed.game_assets,
    game_saves: parsed.game_saves,
    activity_receipts: parsed.activity_receipts,
  });
  assertBackupJsonSize(legacyRaw, legacyLimits);
  const legacy = await decodeSaveLibraryBackup(legacyRaw, legacyLimits);
  const modules = new Map((legacy.library.game_modules ?? []).map((m) => [m.id, m]));
  const seen = new Set(legacy.projects.map((p) => p.moduleId));
  const descriptors: {
    moduleId: string;
    mod: StoredGameModuleRecord;
    entries: Record<string, unknown>[];
    paths: string[];
  }[] = [];
  let bytes = 0;
  let count = 0;

  // Validate aggregate counts and bytes before base64 decoding.
  for (const project of parsed.universal_assets) {
    if (
      !exact(project, ['moduleId', 'entries']) ||
      typeof project.moduleId !== 'string' ||
      seen.has(project.moduleId) ||
      !Array.isArray(project.entries) ||
      !project.entries.length ||
      project.entries.length > UNIVERSAL_PROJECT_DRAFT_BUDGET.maxFiles
    ) {
      throw Error('Invalid or duplicate quota-backed backup project.');
    }
    const mod = modules.get(project.moduleId);
    if (!mod) throw Error('Orphaned quota-backed backup project.');
    seen.add(project.moduleId);
    const paths = sourcePaths(mod);
    count += project.entries.length;
    if (count > MAX_ASSETS) throw Error('Universal backup asset count exceeded.');
    for (const rawEntry of project.entries) {
      if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
        throw Error('Invalid universal backup asset entry.');
      }
      const e = rawEntry as Record<string, unknown>;
      const declaredMime =
        typeof e.mimeType === 'string'
          ? e.mimeType
          : typeof e.mediaType === 'string'
          ? e.mediaType
          : '';
      if (
        typeof e.path !== 'string' ||
        !declaredMime ||
        typeof e.byteLength !== 'number' ||
        !Number.isSafeInteger(e.byteLength) ||
        e.byteLength <= 0 ||
        e.byteLength > UNIVERSAL_PROJECT_DRAFT_BUDGET.maxFileBytes ||
        e.byteLength > UNIVERSAL_LIBRARY_BACKUP_MAX_ASSET_BYTES - bytes ||
        typeof e.sha256 !== 'string' ||
        !/^[a-f0-9]{64}$/.test(e.sha256) ||
        typeof e.dataBase64 !== 'string'
      ) {
        throw Error('Universal backup byte budget or descriptor invalid.');
      }
      bytes += e.byteLength;
    }
    descriptors.push({
      moduleId: project.moduleId,
      mod,
      entries: project.entries as Record<string, unknown>[],
      paths,
    });
  }

  const universalProjects: UniversalRestoredProject[] = [];
  for (const project of descriptors) {
    const rawInputs: { path: string; bytes: Uint8Array; expectedSha256: string; declaredMime: string; byteLength: number }[] = [];
    for (const e of project.entries) {
      const byteLength = e.byteLength as number;
      const dataBase64 = e.dataBase64 as string;
      const padding = (3 - (byteLength % 3)) % 3;
      if (
        dataBase64.length !== 4 * Math.ceil(byteLength / 3) ||
        !/^[A-Za-z0-9+/]*={0,2}$/.test(dataBase64) ||
        dataBase64.length - dataBase64.replace(/=+$/, '').length !== padding
      ) {
        throw Error(`Invalid base64 encoding for "${String(e.path)}".`);
      }
      let decodedBytes: Uint8Array;
      try {
        decodedBytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
      } catch {
        throw Error(`Invalid base64 payload for "${String(e.path)}".`);
      }
      if (decodedBytes.byteLength !== byteLength || encodeBase64(decodedBytes) !== dataBase64) {
        throw Error(`Byte length mismatch for "${String(e.path)}".`);
      }
      rawInputs.push({
        path: canonicalizeAssetPath(e.path as string),
        bytes: decodedBytes,
        expectedSha256: e.sha256 as string,
        declaredMime: (typeof e.mimeType === 'string' ? e.mimeType : e.mediaType) as string,
        byteLength,
      });
    }
    const prepared = await prepareUniversalProjectAssets(
      rawInputs.map((r) => ({ path: r.path, bytes: r.bytes })),
      project.paths,
      { strictSessionGlb: project.mod.game_type === 'study_session' },
    );
    const byPath = new Map(prepared.map((p) => [p.descriptor.path, p]));
    for (const req of rawInputs) {
      const verified = byPath.get(req.path);
      if (
        !verified ||
        verified.descriptor.sha256 !== req.expectedSha256 ||
        verified.descriptor.mimeType !== req.declaredMime
      ) {
        throw Error(`Backup asset integrity mismatch for "${req.path}". Existing data was preserved.`);
      }
    }
    universalProjects.push(Object.freeze({ moduleId: project.moduleId, assets: prepared }));
  }

  const ids = new Set(universalProjects.map((p) => p.moduleId));
  return {
    ...legacy,
    universalProjects: Object.freeze(universalProjects),
    library: {
      ...legacy.library,
      game_modules: legacy.library.game_modules?.map((m) =>
        ids.has(m.id) ? { ...m, installed: false } : m,
      ),
    },
  };
}
