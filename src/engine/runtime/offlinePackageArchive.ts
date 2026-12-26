import {hasWasmAsset} from './assets/guestAssetRuntime';
import type {
  FullLibraryBackup,
  GameFrameworkId,
  GameModuleFile,
  GameModuleRecord,
  SessionRequirements,
  StoredGameModuleRecord,
  StudyItemType,
} from '../../types/study';
import type { GameIntegrationType } from '../gameIntegrationTypes';
import { normalizeFilePath, normalizeProjectFiles, validateProjectFiles } from '../multiFileBundler';
import { assertValidModuleAuthoringSupportedTypes } from '../gameIdePolicy';
import { validateSessionSupportedTypes } from './sessionAuthoring';
import { isSessionEntryPath, isSessionSourcePath } from './sessionFrameworkPolicy';
import { inspectLocalProjectDependencies } from './localEngineProject';
import type { PackageBundleId } from './localPackageBundles';
import type { PackageDependencyLock } from './universal/moduleGraphResolver';
import { verifyProjectDependencyLock } from '../sharedIdeTransfers';
import { validateAdventureSupportedTypes } from './adventureAuthoring';
import { validateIndependentSupportedTypes } from './independentAuthoring';
import {
  canonicalizeAssetPath,
  UNIVERSAL_ASSET_MAX_FILE_BYTES,
  validateAssetReferenceGraph,
  validateUniversalAssetBatchAsync,
} from './assets/assetFormatRegistry';
import type { UniversalDraftAsset } from './assets/universalSessionDraft';
import {
  validateSaveLibraryRecords,
  type SaveLibraryRecords,
} from './gameSaveLibraryBackup';
import { uninstalledSessionBackupLibrary, validateSessionBackupLibrary } from './sessionSourceValidation';
import { parseSessionRequirements } from './sessionCompatibility';
import { normalizeSaveStateVersion } from './gameSaveCodec';
import { FullLibraryBackupSchema } from '../schemas';
import type { RestoredAssetProject } from './assetLibraryBackup';

/* -------------------------------------------------------------------------- */
/* CONSTANTS & LIMITS                                                         */
/* -------------------------------------------------------------------------- */

export const OFFLINE_PACKAGE_EXTENSION = '.studyverse-package.zip';
export const OFFLINE_PACKAGE_FORMAT = 'studyverse-offline-package' as const;
export const OFFLINE_PACKAGE_SCHEMA_VERSION = 1 as const;

export const BACKUP_ZIP_EXTENSION = '.studyverse-backup.zip';
export const BACKUP_ZIP_VERSION = 5 as const;

export const OFFLINE_PACKAGE_LIMITS = Object.freeze({
  maxArchiveBytes: 2 * 1024 * 1024 * 1024,
  maxEntries: 1024,
  maxManifestBytes: 2 * 1024 * 1024,
  maxReadmeBytes: 64 * 1024,
  maxSourceFiles: 256,
  maxSourceFileBytes: 2 * 1024 * 1024,
  maxTotalSourceBytes: 16 * 1024 * 1024,
  maxAssetFiles: 512,
  maxAssetFileBytes: UNIVERSAL_ASSET_MAX_FILE_BYTES,
});

export const BACKUP_ZIP_LIMITS = Object.freeze({
  maxArchiveBytes: 2 * 1024 * 1024 * 1024,
  maxEntries: 4096,
  maxManifestBytes: 128 * 1024 * 1024,
  maxAssetFileBytes: UNIVERSAL_ASSET_MAX_FILE_BYTES,
});

export interface ZipReadableBlob {
  readonly size: number;
  slice(start?: number, end?: number): { arrayBuffer(): Promise<ArrayBuffer> };
}

/* -------------------------------------------------------------------------- */
/* IEEE 802.3 CRC-32 + SHA-256 HELPERS                                        */
/* -------------------------------------------------------------------------- */

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32Update(crc: number, chunk: Uint8Array): number {
  let c = (crc ^ 0xffffffff) >>> 0;
  for (let i = 0; i < chunk.byteLength; i += 1) {
    c = CRC32_TABLE[(c ^ chunk[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function crc32Bytes(bytes: Uint8Array): number {
  return crc32Update(0, bytes);
}

async function sha256HexBytes(bytes: Uint8Array): Promise<string> {
  const source: BufferSource =
    bytes.buffer instanceof ArrayBuffer
      ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      : Uint8Array.from(bytes);
  const digest = await crypto.subtle.digest('SHA-256', source);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/* -------------------------------------------------------------------------- */
/* ARCHIVE PATH CANONICALIZATION & SAFETY                                     */
/* -------------------------------------------------------------------------- */

export function canonicalizeArchivePath(rawPath: string): string {
  if (typeof rawPath !== 'string' || !rawPath) {
    throw new Error('Archive entry path must be a non-empty string.');
  }
  if (rawPath.length > 512) {
    throw new Error(`Archive entry path "${rawPath.slice(0, 64)}..." exceeds 512 characters.`);
  }
  if (/[\x00-\x1f\x7f]/.test(rawPath)) {
    throw new Error('Archive entry path contains invalid control characters.');
  }
  if (rawPath.includes('\\')) {
    throw new Error(`Archive entry path "${rawPath}" cannot contain backslashes.`);
  }
  if (/^[A-Za-z]:/.test(rawPath) || rawPath.startsWith('/')) {
    throw new Error(`Archive entry path "${rawPath}" must be relative.`);
  }
  if (rawPath.endsWith('/')) {
    throw new Error(`Directory entries ("${rawPath}") are not supported.`);
  }
  const segments = rawPath.split('/');
  if (segments.some((s) => !s || s === '.' || s === '..')) {
    throw new Error(`Unsafe archive entry path "${rawPath}".`);
  }
  return segments.join('/');
}

/* -------------------------------------------------------------------------- */
/* STORED (METHOD 0) ZIP WRITER                                               */
/* -------------------------------------------------------------------------- */

export interface StoredZipInput {
  readonly path: string;
  readonly bytes: Uint8Array;
  readonly crc32?: number;
}

type ZipPart = StoredZipInput | { readonly path: string; readonly blob: Blob; readonly crc32: number };

// Snapshot a few MiB per turn. Blob composition avoids retaining another
// archive-sized array of JS buffers while the browser creates the download.
async function snapshotAsset(path: string, bytes: Uint8Array): Promise<ZipPart> {
  const parts: Blob[] = [];
  const step = 2 * 1024 * 1024;
  let crc = 0;
  let lastYield = performance.now();
  for (let start = 0; start < bytes.length; start += step) {
    const view = bytes.buffer instanceof ArrayBuffer
      ? new Uint8Array(bytes.buffer, bytes.byteOffset + start, Math.min(step, bytes.length - start))
      : Uint8Array.from(bytes.subarray(start, start + step));
    crc = crc32Update(crc, view);
    parts.push(new Blob([view]));
    if (performance.now() - lastYield >= 12) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      lastYield = performance.now();
    }
  }
  return { path, blob: new Blob(parts), crc32: crc };
}

const utf8Encoder = new TextEncoder();
const utf8DecoderFatal = new TextDecoder('utf-8', { fatal: true });

function writeUint16LE(view: DataView, offset: number, val: number): void {
  view.setUint16(offset, val & 0xffff, true);
}

function writeUint32LE(view: DataView, offset: number, val: number): void {
  view.setUint32(offset, val >>> 0, true);
}

function toDosDateTime(date = new Date()): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getUTCFullYear()));
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = Math.floor(date.getUTCSeconds() / 2);
  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

export function buildStoredZipBlob(inputs: readonly StoredZipInput[]): Blob {
  return composeStoredZip(inputs);
}

function composeStoredZip(inputs: readonly ZipPart[]): Blob {
  if (inputs.length === 0) {
    throw new Error('Cannot build an empty ZIP archive.');
  }
  if (inputs.length > 0xfffe) {
    throw new Error('Archive exceeds maximum ZIP entry count without ZIP64.');
  }
  const seenLower = new Set<string>();
  const { dosTime, dosDate } = toDosDateTime();

  const localParts: BlobPart[] = [];
  const centralParts: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  let centralDirBytes = 0;

  for (const input of inputs) {
    const path = canonicalizeArchivePath(input.path);
    const lower = path.toLowerCase();
    if (seenLower.has(lower)) {
      throw new Error(`Duplicate or case-colliding archive entry path "${path}".`);
    }
    seenLower.add(lower);

    const nameBytes = utf8Encoder.encode(path);
    if (nameBytes.byteLength > 0xffff) {
      throw new Error(`Archive entry path "${path}" is too long.`);
    }
    const byteLength = 'blob' in input ? input.blob.size : input.bytes.byteLength;
    if (offset + 30 + nameBytes.byteLength + byteLength > 0xffff_fff0) {
      throw new Error('Archive exceeds 4 GiB standard ZIP limit.');
    }
    const crc = 'blob' in input ? input.crc32 : (input.crc32 ?? crc32Bytes(input.bytes)) >>> 0;

    // Local File Header (30 bytes + filename)
    const lfh = new Uint8Array(30 + nameBytes.byteLength);
    const lfhView = new DataView(lfh.buffer);
    writeUint32LE(lfhView, 0, 0x04034b50);
    writeUint16LE(lfhView, 4, 20); // version needed 2.0
    writeUint16LE(lfhView, 6, 0x0800); // UTF-8 filename flag
    writeUint16LE(lfhView, 8, 0); // compression: STORED (0)
    writeUint16LE(lfhView, 10, dosTime);
    writeUint16LE(lfhView, 12, dosDate);
    writeUint32LE(lfhView, 14, crc);
    writeUint32LE(lfhView, 18, byteLength);
    writeUint32LE(lfhView, 22, byteLength);
    writeUint16LE(lfhView, 26, nameBytes.byteLength);
    writeUint16LE(lfhView, 28, 0);
    lfh.set(nameBytes, 30);

    // Central Directory Header (46 bytes + filename)
    const cdh = new Uint8Array(46 + nameBytes.byteLength);
    const cdhView = new DataView(cdh.buffer);
    writeUint32LE(cdhView, 0, 0x02014b50);
    writeUint16LE(cdhView, 4, (3 << 8) | 20); // UNIX + 2.0
    writeUint16LE(cdhView, 6, 20);
    writeUint16LE(cdhView, 8, 0x0800); // UTF-8
    writeUint16LE(cdhView, 10, 0); // STORED
    writeUint16LE(cdhView, 12, dosTime);
    writeUint16LE(cdhView, 14, dosDate);
    writeUint32LE(cdhView, 16, crc);
    writeUint32LE(cdhView, 20, byteLength);
    writeUint32LE(cdhView, 24, byteLength);
    writeUint16LE(cdhView, 28, nameBytes.byteLength);
    writeUint16LE(cdhView, 30, 0);
    writeUint16LE(cdhView, 32, 0);
    writeUint16LE(cdhView, 34, 0);
    writeUint16LE(cdhView, 36, 0);
    writeUint32LE(cdhView, 38, 0o100644 << 16); // regular file permissions
    writeUint32LE(cdhView, 42, offset);
    cdh.set(nameBytes, 46);

    localParts.push(lfh, 'blob' in input ? input.blob :
      input.bytes.buffer instanceof ArrayBuffer
        ? new Uint8Array(input.bytes.buffer, input.bytes.byteOffset, byteLength)
        : Uint8Array.from(input.bytes));
    centralParts.push(cdh);

    offset += lfh.byteLength + byteLength;
    centralDirBytes += cdh.byteLength;
  }

  if (offset + centralDirBytes + 22 > 0xffff_fff0) {
    throw new Error('Archive exceeds 4 GiB standard ZIP limit.');
  }

  // End of Central Directory (22 bytes)
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  writeUint32LE(eocdView, 0, 0x06054b50);
  writeUint16LE(eocdView, 4, 0);
  writeUint16LE(eocdView, 6, 0);
  writeUint16LE(eocdView, 8, inputs.length);
  writeUint16LE(eocdView, 10, inputs.length);
  writeUint32LE(eocdView, 12, centralDirBytes);
  writeUint32LE(eocdView, 16, offset);
  writeUint16LE(eocdView, 20, 0);

  return new Blob([...localParts, ...centralParts, eocd], { type: 'application/zip' });
}

/* -------------------------------------------------------------------------- */
/* CENTRAL-DIRECTORY-FIRST STREAMED ZIP READER                                */
/* -------------------------------------------------------------------------- */

export interface StoredZipEntryInfo {
  readonly path: string;
  readonly crc32: number;
  readonly byteLength: number;
  readonly localHeaderOffset: number;
}

export interface OpenedStoredZipArchive {
  readonly size: number;
  readonly entries: readonly StoredZipEntryInfo[];
  getEntry(path: string): StoredZipEntryInfo | undefined;
  readEntryBytes(entry: StoredZipEntryInfo, maxBytes?: number): Promise<Uint8Array>;
  readEntryText(entry: StoredZipEntryInfo, maxBytes?: number): Promise<string>;
}

export interface OpenStoredZipOptions {
  readonly maxArchiveBytes?: number;
  readonly maxEntries?: number;
  readonly maxTotalUncompressedBytes?: number;
}

export async function openStoredZipArchive(
  file: ZipReadableBlob,
  options: OpenStoredZipOptions = {},
): Promise<OpenedStoredZipArchive> {
  const maxArchiveBytes = options.maxArchiveBytes ?? 2 * 1024 * 1024 * 1024;
  const maxEntries = options.maxEntries ?? 4096;
  const maxTotalUncompressedBytes = options.maxTotalUncompressedBytes ?? maxArchiveBytes;

  if (!Number.isSafeInteger(file.size) || file.size < 22 || file.size > maxArchiveBytes) {
    throw new Error('ZIP archive is empty, invalid, or exceeds the allowed archive size limit.');
  }

  const tailLen = Math.min(file.size, 65_557);
  const tailStart = file.size - tailLen;
  const tailBytes = new Uint8Array(await file.slice(tailStart, file.size).arrayBuffer());
  if (tailBytes.byteLength !== tailLen) {
    throw new Error('ZIP archive size changed while reading.');
  }
  const tailView = new DataView(tailBytes.buffer, tailBytes.byteOffset, tailBytes.byteLength);

  let eocdPosInTail = -1;
  for (let i = tailLen - 22; i >= 0; i -= 1) {
    if (tailView.getUint32(i, true) === 0x06054b50) {
      const commentLen = tailView.getUint16(i + 20, true);
      if (i + 22 + commentLen === tailLen) {
        eocdPosInTail = i;
        break;
      }
    }
  }
  if (eocdPosInTail < 0) {
    throw new Error('Invalid ZIP archive: End of Central Directory record not found.');
  }

  // Reject ZIP64 EOCD locator (0x07064b50) immediately before EOCD
  if (eocdPosInTail >= 20 && tailView.getUint32(eocdPosInTail - 20, true) === 0x07064b50) {
    throw new Error('ZIP64 archives are not supported.');
  }

  const diskNumber = tailView.getUint16(eocdPosInTail + 4, true);
  const cdStartDisk = tailView.getUint16(eocdPosInTail + 6, true);
  const entriesOnDisk = tailView.getUint16(eocdPosInTail + 8, true);
  const entriesTotal = tailView.getUint16(eocdPosInTail + 10, true);
  const cdSize = tailView.getUint32(eocdPosInTail + 12, true);
  const cdOffset = tailView.getUint32(eocdPosInTail + 16, true);

  if (diskNumber !== 0 || cdStartDisk !== 0 || entriesOnDisk !== entriesTotal) {
    throw new Error('Multi-disk ZIP archives are not supported.');
  }
  if (
    entriesTotal === 0xffff ||
    cdSize === 0xffffffff ||
    cdOffset === 0xffffffff
  ) {
    throw new Error('ZIP64 archives are not supported.');
  }
  if (entriesTotal <= 0 || entriesTotal > maxEntries) {
    throw new Error(`ZIP archive entry count (${entriesTotal}) exceeds allowed bounds (1..${maxEntries}).`);
  }

  const eocdAbsOffset = tailStart + eocdPosInTail;
  if (cdOffset < 0 || cdSize <= 0 || cdOffset + cdSize !== eocdAbsOffset) {
    throw new Error('Invalid ZIP Central Directory offsets.');
  }
  if (cdSize > 32 * 1024 * 1024) {
    throw new Error('ZIP Central Directory exceeds 32 MiB safety limit.');
  }

  const cdBytes = new Uint8Array(await file.slice(cdOffset, cdOffset + cdSize).arrayBuffer());
  if (cdBytes.byteLength !== cdSize) {
    throw new Error('ZIP Central Directory changed while reading.');
  }
  const cdView = new DataView(cdBytes.buffer, cdBytes.byteOffset, cdBytes.byteLength);

  const entries: StoredZipEntryInfo[] = [];
  const byPath = new Map<string, StoredZipEntryInfo>();
  const seenLower = new Set<string>();
  let cursor = 0;
  let totalUncompressed = 0;

  for (let idx = 0; idx < entriesTotal; idx += 1) {
    if (cursor + 46 > cdSize) {
      throw new Error('Truncated ZIP Central Directory entry.');
    }
    if (cdView.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error('Corrupted ZIP Central Directory header signature.');
    }
    const versionMadeBy = cdView.getUint16(cursor + 4, true);
    const flags = cdView.getUint16(cursor + 8, true);
    const method = cdView.getUint16(cursor + 10, true);
    const crc = cdView.getUint32(cursor + 16, true);
    const compSize = cdView.getUint32(cursor + 20, true);
    const uncompSize = cdView.getUint32(cursor + 24, true);
    const nameLen = cdView.getUint16(cursor + 28, true);
    const extraLen = cdView.getUint16(cursor + 30, true);
    const commentLen = cdView.getUint16(cursor + 32, true);
    const entryDisk = cdView.getUint16(cursor + 34, true);
    const extAttrs = cdView.getUint32(cursor + 38, true);
    const localHeaderOffset = cdView.getUint32(cursor + 42, true);

    if (cursor + 46 + nameLen + extraLen + commentLen > cdSize) {
      throw new Error('Truncated ZIP Central Directory variable fields.');
    }

    if ((flags & 0x0001) !== 0 || (flags & 0x0040) !== 0) {
      throw new Error('Encrypted ZIP archives are not supported.');
    }
    if (method !== 0) {
      throw new Error('Compressed ZIP entries are not supported; StudyVerse packages require uncompressed (STORED) ZIP archives.');
    }
    if (entryDisk !== 0) {
      throw new Error('Multi-disk ZIP entries are not supported.');
    }
    if (
      compSize === 0xffffffff ||
      uncompSize === 0xffffffff ||
      localHeaderOffset === 0xffffffff
    ) {
      throw new Error('ZIP64 entry sizes or offsets are not supported.');
    }
    if (compSize !== uncompSize) {
      throw new Error('Corrupted STORED ZIP entry: compressed and uncompressed sizes differ.');
    }

    // Check extra fields for ZIP64 tag (0x0001)
    let exCursor = cursor + 46 + nameLen;
    const exEnd = exCursor + extraLen;
    while (exCursor + 4 <= exEnd) {
      const headerId = cdView.getUint16(exCursor, true);
      const dataSize = cdView.getUint16(exCursor + 2, true);
      if (headerId === 0x0001) {
        throw new Error('ZIP64 extra fields are not supported.');
      }
      exCursor += 4 + dataSize;
    }

    // Reject symlinks and non-regular UNIX file modes
    const hostOs = versionMadeBy >>> 8;
    if (hostOs === 3 || hostOs === 19) {
      const unixMode = (extAttrs >>> 16) & 0o170000;
      if (unixMode === 0o120000) {
        throw new Error('Symbolic links inside ZIP archives are rejected.');
      }
      if (unixMode !== 0 && unixMode !== 0o100000) {
        throw new Error('Unsupported special file type inside ZIP archive.');
      }
    }

    const nameSlice = cdBytes.subarray(cursor + 46, cursor + 46 + nameLen);
    let rawName: string;
    try {
      rawName = utf8DecoderFatal.decode(nameSlice);
    } catch {
      throw new Error('Archive entry filename is not valid UTF-8.');
    }

    const path = canonicalizeArchivePath(rawName);
    const lower = path.toLowerCase();
    if (seenLower.has(lower)) {
      throw new Error(`Duplicate or case-colliding ZIP archive path "${path}".`);
    }
    seenLower.add(lower);

    totalUncompressed += uncompSize;
    if (totalUncompressed > maxTotalUncompressedBytes) {
      throw new Error('Archive uncompressed size exceeds maximum limit.');
    }
    if (localHeaderOffset + 30 > cdOffset) {
      throw new Error(`Invalid local header offset for "${path}".`);
    }

    const info: StoredZipEntryInfo = Object.freeze({
      path,
      crc32: crc >>> 0,
      byteLength: uncompSize,
      localHeaderOffset,
    });
    entries.push(info);
    byPath.set(path, info);
    cursor += 46 + nameLen + extraLen + commentLen;
  }

  if (cursor !== cdSize) {
    throw new Error('Unexpected trailing bytes inside ZIP Central Directory.');
  }

  async function readEntryBytes(entry: StoredZipEntryInfo, maxBytes?: number): Promise<Uint8Array> {
    if (maxBytes !== undefined && entry.byteLength > maxBytes) {
      throw new Error(`Archive entry "${entry.path}" (${entry.byteLength} bytes) exceeds limit (${maxBytes} bytes).`);
    }
    const lfhHeader = new Uint8Array(
      await file.slice(entry.localHeaderOffset, entry.localHeaderOffset + 30).arrayBuffer(),
    );
    if (lfhHeader.byteLength !== 30) {
      throw new Error(`Truncated local file header for "${entry.path}".`);
    }
    const lfhView = new DataView(lfhHeader.buffer, lfhHeader.byteOffset, 30);
    if (lfhView.getUint32(0, true) !== 0x04034b50) {
      throw new Error(`Invalid local file header signature for "${entry.path}".`);
    }
    const lfhFlags = lfhView.getUint16(6, true);
    const lfhMethod = lfhView.getUint16(8, true);
    const lfhNameLen = lfhView.getUint16(26, true);
    const lfhExtraLen = lfhView.getUint16(28, true);
    if ((lfhFlags & 0x0001) !== 0 || lfhMethod !== 0) {
      throw new Error(`Unsupported or encrypted local entry "${entry.path}".`);
    }

    const dataStart = entry.localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    const dataEnd = dataStart + entry.byteLength;
    if (dataEnd > cdOffset) {
      throw new Error(`Archive entry "${entry.path}" overflows Central Directory boundary.`);
    }

    const output = new Uint8Array(entry.byteLength);
    const CHUNK = 4 * 1024 * 1024;
    let crc = 0;
    let pos = 0;
    while (pos < entry.byteLength) {
      const nextEnd = Math.min(entry.byteLength, pos + CHUNK);
      const chunk = new Uint8Array(
        await file.slice(dataStart + pos, dataStart + nextEnd).arrayBuffer(),
      );
      if (chunk.byteLength !== nextEnd - pos) {
        throw new Error(`Archive entry "${entry.path}" changed or truncated while reading.`);
      }
      crc = crc32Update(crc, chunk);
      output.set(chunk, pos);
      pos = nextEnd;
    }

    if (crc >>> 0 !== entry.crc32 >>> 0) {
      throw new Error(`CRC-32 integrity check failed for "${entry.path}".`);
    }
    return output;
  }

  async function readEntryText(entry: StoredZipEntryInfo, maxBytes?: number): Promise<string> {
    const bytes = await readEntryBytes(entry, maxBytes);
    try {
      return utf8DecoderFatal.decode(bytes);
    } catch {
      throw new Error(`Archive text file "${entry.path}" is not valid UTF-8.`);
    }
  }

  return Object.freeze({
    size: file.size,
    entries: Object.freeze(entries),
    getEntry: (path: string) => byPath.get(path),
    readEntryBytes,
    readEntryText,
  });
}

/* -------------------------------------------------------------------------- */
/* .studyverse-package.zip CODEC (P11.03)                                     */
/* -------------------------------------------------------------------------- */

export interface OfflinePackageSourceEntry {
  readonly path: string;
  readonly byteLength: number;
  readonly sha256: string;
}

export interface OfflinePackageAssetEntry {
  readonly path: string;
  readonly mimeType: string;
  readonly byteLength: number;
  readonly sha256: string;
  readonly width?: number;
  readonly height?: number;
}

export interface OfflinePackageManifest {
  readonly format: typeof OFFLINE_PACKAGE_FORMAT;
  readonly schema_version: typeof OFFLINE_PACKAGE_SCHEMA_VERSION;
  readonly package_kind: 'source' | 'runnable';
  readonly app: 'StudyVerse Offline';
  readonly created_at: string;
  readonly module: {
    readonly name: string;
    readonly bundle_name: string | null;
    readonly description: string;
    readonly game_type: GameIntegrationType;
    readonly framework: 'vanilla';
    readonly supported_types: readonly StudyItemType[];
    readonly state_version: number;
    readonly session_requirements?: SessionRequirements;
  };
  readonly entry_file: string;
  readonly source_files: readonly OfflinePackageSourceEntry[];
  readonly assets: readonly OfflinePackageAssetEntry[];
  readonly dependency_lock: PackageDependencyLock;
  readonly execution_requirements: {
    readonly requires_studyverse_origin: true;
    readonly disallow_file_protocol: true;
    readonly requires_cached_packages: readonly PackageBundleId[];
    readonly requires_wasm: boolean;
    readonly host_note: string;
  };
}

export interface BuildOfflinePackageZipInput {
  readonly packageKind?: 'source' | 'runnable';
  readonly name: string;
  readonly bundle_name?: string | null;
  readonly description?: string;
  readonly game_type: GameIntegrationType;
  readonly framework?: GameFrameworkId;
  readonly supported_types: readonly StudyItemType[];
  readonly state_version?: number;
  readonly session_requirements?: SessionRequirements;
  readonly entry_file?: string;
  readonly files?: readonly GameModuleFile[];
  readonly source_code: string;
  readonly assets?: ReadonlyArray<{ readonly path: string; readonly bytes: Uint8Array }>;
}

export interface DecodedOfflinePackageZip {
  readonly manifest: OfflinePackageManifest;
  readonly sourceFiles: readonly GameModuleFile[];
  readonly entryFile: string;
  readonly assets: readonly UniversalDraftAsset[];
  readonly dependencyLock: PackageDependencyLock;
}

function validateCategorySupportedTypes(
  gameType: GameIntegrationType,
  rawTypes: readonly StudyItemType[],
): StudyItemType[] {
  if (gameType === 'study_session') {
    return validateSessionSupportedTypes([...rawTypes]);
  }
  if (gameType === 'study_adventure') {
    return validateAdventureSupportedTypes([...rawTypes]);
  }
  if (gameType === 'independent') {
    return validateIndependentSupportedTypes([...rawTypes]);
  }
  if (gameType === 'standard_study') {
    return assertValidModuleAuthoringSupportedTypes('standard_study', [...rawTypes]);
  }
  throw new Error(`Unsupported game category "${String(gameType)}" for offline package.`);
}

function buildPackageReadme(manifest: OfflinePackageManifest): string {
  const deps =
    manifest.execution_requirements.requires_cached_packages.length > 0
      ? manifest.execution_requirements.requires_cached_packages.join(', ')
      : 'None (native Web APIs only)';
  return [
    `StudyVerse Offline Package (${manifest.format} v${manifest.schema_version})`,
    `Title: ${manifest.module.name}`,
    `Category: ${manifest.module.game_type}`,
    `Package kind: ${manifest.package_kind}`,
    `Entry file: ${manifest.entry_file}`,
    `Required StudyVerse local packages: ${deps}`,
    `Requires WASM: ${manifest.execution_requirements.requires_wasm ? 'yes' : 'no'}`,
    '',
    'EXECUTION REQUIREMENTS:',
    '1. Import this .studyverse-package.zip into StudyVerse Offline (HTTP/HTTPS origin or installed PWA).',
    '2. Opening extracted files directly over file:// is not supported because StudyVerse scopes assets,',
    '   service-worker cached packages, WASM directives, and study isolation inside its HTTP(S) host.',
    '3. Keep required local packages cached offline before disconnecting.',
  ].join('\n');
}

function sanitizePackageSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'game';
}

export async function buildOfflinePackageZipBlob(
  input: BuildOfflinePackageZipInput,
): Promise<{ blob: Blob; filename: string; manifest: OfflinePackageManifest }> {
  const framework = input.framework ?? 'vanilla';
  if (framework !== 'vanilla') {
    throw new Error(`Unsupported framework "${String(framework)}". Only Vanilla JS is supported.`);
  }
  const gameType = input.game_type;
  const supportedTypes = validateCategorySupportedTypes(gameType, input.supported_types);
  const stateVersion =
    gameType === 'study_adventure' || gameType === 'independent' || (input.state_version ?? 1) > 1
      ? normalizeSaveStateVersion(input.state_version ?? 1)
      : 1;
  const sessionRequirements =
    gameType === 'study_session' && input.session_requirements
      ? parseSessionRequirements(input.session_requirements)
      : undefined;

  const project = normalizeProjectFiles(
    'vanilla',
    input.files ? [...input.files] : undefined,
    input.entry_file,
    input.source_code,
  );
  const entryContent = project.files.find((f) => f.path === project.entryFile)?.content ?? '';
  if (!project.files.length || !entryContent.trim()) {
    throw new Error('Cannot package an empty project.');
  }
  if (gameType === 'study_session') {
    if (!isSessionEntryPath('vanilla', project.entryFile) || project.files.some((f) => !isSessionSourcePath('vanilla', f.path))) {
      throw new Error('Study Session packages require valid Vanilla JS entry and source files.');
    }
  }
  const diagnostics = validateProjectFiles(
    'vanilla',
    project.files,
    project.entryFile,
    true,
    true,
    true,
  );
  const errDiag = diagnostics.find((d) => d.severity === 'error');
  if (errDiag) {
    throw new Error(`Fix project errors before packaging: ${errDiag.message}`);
  }

  const inspection = inspectLocalProjectDependencies({
    framework: 'vanilla',
    files: project.files,
    entryFile: project.entryFile,
    sourceCode: entryContent,
  });

  if (project.files.length > OFFLINE_PACKAGE_LIMITS.maxSourceFiles) {
    throw new Error('Source file count exceeds offline package limit.');
  }

  const zipInputs: ZipPart[] = [];
  const sourceEntries: OfflinePackageSourceEntry[] = [];
  const sourcePathLower = new Set<string>();
  let totalSourceBytes = 0;

  for (const file of project.files) {
    const cleanPath = normalizeFilePath(file.path);
    sourcePathLower.add(cleanPath.toLowerCase());
    const bytes = utf8Encoder.encode(file.content);
    if (bytes.byteLength > OFFLINE_PACKAGE_LIMITS.maxSourceFileBytes) {
      throw new Error(`Source file "${cleanPath}" exceeds 2 MiB limit.`);
    }
    totalSourceBytes += bytes.byteLength;
    if (totalSourceBytes > OFFLINE_PACKAGE_LIMITS.maxTotalSourceBytes) {
      throw new Error('Total source code exceeds 16 MiB limit.');
    }
    const sha256 = await sha256HexBytes(bytes);
    sourceEntries.push(Object.freeze({ path: cleanPath, byteLength: bytes.byteLength, sha256 }));
    zipInputs.push({ path: `source/${cleanPath}`, bytes });
  }

  const rawAssets = input.assets ?? [];
  if (rawAssets.length > OFFLINE_PACKAGE_LIMITS.maxAssetFiles) {
    throw new Error(`Asset count exceeds offline package limit (${OFFLINE_PACKAGE_LIMITS.maxAssetFiles}).`);
  }

  const payloadBytes = rawAssets.reduce((sum, asset) => sum + asset.bytes.byteLength, totalSourceBytes);
  if (payloadBytes > OFFLINE_PACKAGE_LIMITS.maxArchiveBytes) throw Error('Offline package exceeds 2 GiB.');
  const normalizedInputs: { path: string; bytes: Uint8Array }[] = [];
  const seenAssetLower = new Set<string>();
  for (const asset of rawAssets) {
    const cleanPath = canonicalizeAssetPath(asset.path);
    const lower = cleanPath.toLowerCase();
    if (sourcePathLower.has(lower)) {
      throw new Error(`Asset "${cleanPath}" collides with a project source file.`);
    }
    if (seenAssetLower.has(lower)) {
      throw new Error(`Duplicate asset path "${cleanPath}".`);
    }
    seenAssetLower.add(lower);
    normalizedInputs.push({ path: cleanPath, bytes: asset.bytes });
  }
  const validatedAssets = await validateUniversalAssetBatchAsync(normalizedInputs, {
    strictSessionGlb: gameType === 'study_session',
    maxFileBytes: OFFLINE_PACKAGE_LIMITS.maxAssetFileBytes,
  });
  validateAssetReferenceGraph(validatedAssets);

  const assetEntries: OfflinePackageAssetEntry[] = [];
  for (const validated of validatedAssets) {
    const sha256 = await sha256HexBytes(validated.bytes);
    assetEntries.push(
      Object.freeze({
        path: validated.path,
        mimeType: validated.mimeType,
        byteLength: validated.byteLength,
        sha256,
        ...(validated.width !== undefined ? { width: validated.width } : {}),
        ...(validated.height !== undefined ? { height: validated.height } : {}),
      }),
    );
    zipInputs.push(await snapshotAsset(`assets/${validated.path}`, validated.bytes));
  }

  const manifest: OfflinePackageManifest = Object.freeze({
    format: OFFLINE_PACKAGE_FORMAT,
    schema_version: OFFLINE_PACKAGE_SCHEMA_VERSION,
    package_kind: input.packageKind ?? 'source',
    app: 'StudyVerse Offline',
    created_at: new Date().toISOString(),
    module: Object.freeze({
      name: input.name.trim() || 'Custom Game',
      bundle_name: input.bundle_name?.trim() || null,
      description: input.description?.trim() ?? '',
      game_type: gameType,
      framework: 'vanilla',
      supported_types: Object.freeze([...supportedTypes]),
      state_version: stateVersion,
      ...(sessionRequirements ? { session_requirements: sessionRequirements } : {}),
    }),
    entry_file: project.entryFile,
    source_files: Object.freeze(sourceEntries),
    assets: Object.freeze(assetEntries),
    dependency_lock: inspection.lock,
    execution_requirements: Object.freeze({
      requires_studyverse_origin: true,
      disallow_file_protocol: true,
      requires_cached_packages: Object.freeze([...inspection.requiredBundleIds]),
      requires_wasm: inspection.requiresWasm || hasWasmAsset(assetEntries),
      host_note:
        'Import into StudyVerse Offline (HTTP/HTTPS origin or installed PWA). Do not open over file://.',
    }),
  });

  const manifestBytes = utf8Encoder.encode(JSON.stringify(manifest, null, 2));
  if (manifestBytes.byteLength > OFFLINE_PACKAGE_LIMITS.maxManifestBytes) {
    throw new Error('Package manifest exceeds 2 MiB limit.');
  }
  const readmeBytes = utf8Encoder.encode(buildPackageReadme(manifest));

  const blob = composeStoredZip([
    { path: 'manifest.json', bytes: manifestBytes },
    { path: 'README.txt', bytes: readmeBytes },
    ...zipInputs,
  ]);

  if (blob.size > OFFLINE_PACKAGE_LIMITS.maxArchiveBytes) {
    throw new Error('Offline package exceeds the 2 GiB limit including project metadata.');
  }

  return {
    blob,
    filename: `${sanitizePackageSlug(manifest.module.name)}${OFFLINE_PACKAGE_EXTENSION}`,
    manifest,
  };
}

export async function readOfflinePackageZip(
  file: ZipReadableBlob,
  checkStorage?: (assetBytes: number) => Promise<unknown>,
): Promise<DecodedOfflinePackageZip> {
  const archive = await openStoredZipArchive(file, {
    maxArchiveBytes: OFFLINE_PACKAGE_LIMITS.maxArchiveBytes,
    maxEntries: OFFLINE_PACKAGE_LIMITS.maxEntries,
    maxTotalUncompressedBytes: OFFLINE_PACKAGE_LIMITS.maxArchiveBytes,
  });

  const manifestEntry = archive.getEntry('manifest.json');
  if (!manifestEntry) {
    throw new Error('Invalid StudyVerse package: missing manifest.json.');
  }
  const manifestRaw = await archive.readEntryText(manifestEntry, OFFLINE_PACKAGE_LIMITS.maxManifestBytes);
  let parsedManifest: unknown;
  try {
    parsedManifest = JSON.parse(manifestRaw);
  } catch {
    throw new Error('Invalid StudyVerse package: manifest.json is not valid JSON.');
  }
  if (!parsedManifest || typeof parsedManifest !== 'object' || Array.isArray(parsedManifest)) {
    throw new Error('Invalid StudyVerse package manifest.');
  }
  const m = parsedManifest as Record<string, unknown>;
  if (
    m.format !== OFFLINE_PACKAGE_FORMAT ||
    m.schema_version !== OFFLINE_PACKAGE_SCHEMA_VERSION ||
    (m.package_kind !== 'source' && m.package_kind !== 'runnable') ||
    m.app !== 'StudyVerse Offline' ||
    typeof m.entry_file !== 'string' ||
    !Array.isArray(m.source_files) ||
    !Array.isArray(m.assets) ||
    !m.module ||
    typeof m.module !== 'object'
  ) {
    throw new Error('Unsupported or corrupted StudyVerse offline package manifest.');
  }

  const modObj = m.module as Record<string, unknown>;
  if (modObj.framework !== 'vanilla') {
    throw new Error(
      `Unsupported game framework "${String(modObj.framework ?? 'unknown')}". Only Vanilla JavaScript is supported.`,
    );
  }
  const gameType = modObj.game_type as GameIntegrationType;
  const supportedTypes = validateCategorySupportedTypes(
    gameType,
    Array.isArray(modObj.supported_types) ? (modObj.supported_types as StudyItemType[]) : [],
  );
  const name = typeof modObj.name === 'string' && modObj.name.trim() ? modObj.name.trim() : '';
  if (!name || name.length > 256) {
    throw new Error('Package module name is missing or invalid.');
  }
  const stateVersion = normalizeSaveStateVersion((modObj.state_version as number | undefined) ?? 1);
  const sessionRequirements =
    gameType === 'study_session' && modObj.session_requirements !== undefined
      ? parseSessionRequirements(modObj.session_requirements)
      : undefined;

  if (m.source_files.length === 0 || m.source_files.length > OFFLINE_PACKAGE_LIMITS.maxSourceFiles) {
    throw new Error('Package source file list is invalid or exceeds limits.');
  }
  if (m.assets.length > OFFLINE_PACKAGE_LIMITS.maxAssetFiles) {
    throw new Error('Package asset list exceeds file limit.');
  }

  const expectedZipPaths = new Set<string>(['manifest.json']);
  if (archive.getEntry('README.txt')) {
    expectedZipPaths.add('README.txt');
  }

  const sourceFiles: GameModuleFile[] = [];
  const sourcePathLower = new Set<string>();
  let totalSourceBytes = 0;

  for (const rawEntry of m.source_files) {
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
      throw new Error('Invalid source file descriptor in package manifest.');
    }
    const e = rawEntry as Record<string, unknown>;
    if (
      typeof e.path !== 'string' ||
      !Number.isSafeInteger(e.byteLength) ||
      typeof e.sha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(e.sha256)
    ) {
      throw new Error('Malformed source file entry in package manifest.');
    }
    const cleanPath = normalizeFilePath(e.path);
    const zipPath = `source/${cleanPath}`;
    const entry = archive.getEntry(zipPath);
    if (!entry) {
      throw new Error(`Missing source file "${cleanPath}" in offline package.`);
    }
    expectedZipPaths.add(zipPath);
    if (entry.byteLength !== e.byteLength || entry.byteLength > OFFLINE_PACKAGE_LIMITS.maxSourceFileBytes) {
      throw new Error(`Source file "${cleanPath}" byte length mismatch or exceeds limit.`);
    }
    totalSourceBytes += entry.byteLength;
    if (totalSourceBytes > OFFLINE_PACKAGE_LIMITS.maxTotalSourceBytes) {
      throw new Error('Package source code exceeds 16 MiB limit.');
    }
    const bytes = await archive.readEntryBytes(entry, OFFLINE_PACKAGE_LIMITS.maxSourceFileBytes);
    const actualSha = await sha256HexBytes(bytes);
    if (actualSha !== e.sha256) {
      throw new Error(`SHA-256 verification failed for source file "${cleanPath}".`);
    }
    let content: string;
    try {
      content = utf8DecoderFatal.decode(bytes);
    } catch {
      throw new Error(`Source file "${cleanPath}" is not valid UTF-8.`);
    }
    sourcePathLower.add(cleanPath.toLowerCase());
    sourceFiles.push({ path: cleanPath, content });
  }

  const normalizedEntry = normalizeFilePath(m.entry_file);
  if (!sourceFiles.some((f) => f.path === normalizedEntry)) {
    throw new Error(`Declared entry file "${normalizedEntry}" is missing from package sources.`);
  }
  const diagnostics = validateProjectFiles('vanilla', sourceFiles, normalizedEntry, true, true, true);
  const errDiag = diagnostics.find((d) => d.severity === 'error');
  if (errDiag) {
    throw new Error(`Package source failed validation: ${errDiag.message}`);
  }

  const dependencyLock = verifyProjectDependencyLock(m.dependency_lock, {
    framework: 'vanilla',
    files: sourceFiles,
    entryFile: normalizedEntry,
  });

  // Validate and count each entry once before allocating any asset buffers.
  const planned: { path: string; entry: StoredZipEntryInfo; sha: string }[] = [];
  const assetPaths = new Set<string>();
  let assetBytes = 0;

  for (const rawAsset of m.assets) {
    if (!rawAsset || typeof rawAsset !== 'object' || Array.isArray(rawAsset)) {
      throw new Error('Invalid asset descriptor in package manifest.');
    }
    const a = rawAsset as Record<string, unknown>;
    if (
      typeof a.path !== 'string' ||
      !Number.isSafeInteger(a.byteLength) ||
      typeof a.sha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(a.sha256)
    ) {
      throw new Error('Malformed asset entry in package manifest.');
    }
    const cleanPath = canonicalizeAssetPath(a.path);
    if (sourcePathLower.has(cleanPath.toLowerCase())) {
      throw new Error(`Package asset "${cleanPath}" collides with a source file.`);
    }
    const zipPath = `assets/${cleanPath}`;
    const entry = archive.getEntry(zipPath);
    if (!entry) {
      throw new Error(`Missing binary asset "${cleanPath}" in offline package.`);
    }
    if (assetPaths.has(cleanPath.toLowerCase())) throw Error('Duplicate asset in offline package.');
    assetPaths.add(cleanPath.toLowerCase());
    expectedZipPaths.add(zipPath);
    if (entry.byteLength !== a.byteLength || entry.byteLength > OFFLINE_PACKAGE_LIMITS.maxAssetFileBytes) {
      throw new Error(`Package asset "${cleanPath}" size mismatch or exceeds limit.`);
    }
    assetBytes += entry.byteLength;
    if (assetBytes > file.size) throw Error('Invalid package asset total.');
    planned.push({ path: cleanPath, entry, sha: a.sha256 });
  }
  if (assetBytes) await checkStorage?.(assetBytes);
  const rawAssetBatch: { path: string; bytes: Uint8Array; actualSha: string }[] = [];
  for (const {path: cleanPath, entry, sha} of planned) {
    const bytes = await archive.readEntryBytes(entry, OFFLINE_PACKAGE_LIMITS.maxAssetFileBytes);
    const actualSha = await sha256HexBytes(bytes);
    if (actualSha !== sha) {
      throw new Error(`SHA-256 verification failed for package asset "${cleanPath}".`);
    }
    rawAssetBatch.push({ path: cleanPath, bytes, actualSha });
  }

  const validatedAssets = await validateUniversalAssetBatchAsync(
    rawAssetBatch.map(({ path, bytes }) => ({ path, bytes })),
    {
      strictSessionGlb: gameType === 'study_session',
      maxFileBytes: OFFLINE_PACKAGE_LIMITS.maxAssetFileBytes,
    },
  );
  validateAssetReferenceGraph(validatedAssets);

  const draftAssets: UniversalDraftAsset[] = validatedAssets.map((validated, index) =>
    Object.freeze({
      descriptor: Object.freeze({
        path: validated.path,
        mimeType: validated.mimeType,
        category: validated.category,
        byteLength: validated.byteLength,
        sha256: rawAssetBatch[index].actualSha,
        ...(validated.width !== undefined ? { width: validated.width } : {}),
        ...(validated.height !== undefined ? { height: validated.height } : {}),
        ...(validated.sanitized ? { sanitized: true } : {}),
        referencedPaths: validated.referencedPaths,
      }),
      bytes: validated.bytes,
    }),
  );

  // Reject undeclared/extra files in package archive
  for (const zipEntry of archive.entries) {
    if (!expectedZipPaths.has(zipEntry.path)) {
      throw new Error(`Unexpected undeclared entry "${zipEntry.path}" in offline package.`);
    }
  }

  return Object.freeze({
    manifest: parsedManifest as OfflinePackageManifest,
    sourceFiles: Object.freeze(sourceFiles),
    entryFile: normalizedEntry,
    assets: Object.freeze(draftAssets),
    dependencyLock,
  });
}

/* -------------------------------------------------------------------------- */
/* .studyverse-backup.zip CODEC (backup_version: 5 — STREAMED CAS BACKUP)     */
/* -------------------------------------------------------------------------- */

export interface BackupZipLegacyProject {
  readonly moduleId: string;
  readonly assets: readonly {
    readonly path: string;
    readonly mediaType: string;
    readonly byteLength: number;
    readonly sha256: string;
  }[];
}

export interface BackupZipUniversalProject {
  readonly moduleId: string;
  readonly storageBackend: 'opfs' | 'indexeddb' | 'memory';
  readonly entries: readonly {
    readonly path: string;
    readonly mimeType: string;
    readonly byteLength: number;
    readonly digest: string; // sha256:<hex>
    readonly width?: number;
    readonly height?: number;
  }[];
}

export interface BackupZipManifest extends SaveLibraryRecords {
  readonly backup_version: typeof BACKUP_ZIP_VERSION;
  readonly app: 'StudyVerse Offline';
  readonly exported_at: string;
  readonly library: FullLibraryBackup;
  readonly legacy_projects: readonly BackupZipLegacyProject[];
  readonly universal_projects: readonly BackupZipUniversalProject[];
  readonly cas_objects: readonly { readonly digest: string; readonly byteLength: number }[];
}

export interface DecodedBackupZipArchive {
  readonly archive: OpenedStoredZipArchive;
  readonly manifest: BackupZipManifest;
  readCasObjectBytes(sha256: string, expectedByteLength: number): Promise<Uint8Array>;
}

export async function buildBackupZipArchiveBlob(input: {
  readonly library: FullLibraryBackup;
  readonly saveRecords: SaveLibraryRecords;
  readonly legacyProjects: readonly RestoredAssetProject[];
  readonly universalProjects: readonly BackupZipUniversalProject[];
  readonly casBlobs: ReadonlyMap<string, Uint8Array>; // digest "sha256:<hex>" or "<hex>" -> bytes
}): Promise<Blob> {
  const assetModuleIds = new Set<string>([
    ...input.legacyProjects.map((p) => p.moduleId),
    ...input.universalProjects.map((p) => p.moduleId),
  ]);

  const sanitizedLibrary = uninstalledSessionBackupLibrary(structuredClone(input.library));
  const normalizedLibrary: FullLibraryBackup = {
    ...sanitizedLibrary,
    game_modules: sanitizedLibrary.game_modules?.map((m) =>
      assetModuleIds.has(m.id) || m.game_type === 'study_adventure' || m.game_type === 'independent'
        ? { ...m, installed: false }
        : m,
    ),
  };

  const legacyMeta: BackupZipLegacyProject[] = [];
  const casByHex = new Map<string, Uint8Array>();

  const registerCas = async (hexDigest: string, bytes: Uint8Array) => {
    const cleanHex = hexDigest.startsWith('sha256:') ? hexDigest.slice(7) : hexDigest;
    if (!/^[a-f0-9]{64}$/.test(cleanHex)) {
      throw new Error(`Invalid CAS digest "${hexDigest}".`);
    }
    const actualHex = await sha256HexBytes(bytes);
    if (actualHex !== cleanHex) {
      throw new Error(`Backup CAS integrity check failed for "${cleanHex}".`);
    }
    if (!casByHex.has(cleanHex)) {
      casByHex.set(cleanHex, bytes);
    }
  };

  for (const project of input.legacyProjects) {
    const entries = [];
    for (const asset of project.assets) {
      await registerCas(asset.descriptor.sha256, asset.bytes);
      entries.push({
        path: asset.descriptor.path,
        mediaType: asset.descriptor.mediaType,
        byteLength: asset.descriptor.byteLength,
        sha256: asset.descriptor.sha256,
      });
    }
    legacyMeta.push({ moduleId: project.moduleId, assets: entries });
  }

  for (const uProject of input.universalProjects) {
    for (const entry of uProject.entries) {
      const bytes = input.casBlobs.get(entry.digest) ?? input.casBlobs.get(entry.digest.slice(7));
      if (!bytes || bytes.byteLength !== entry.byteLength) {
        throw new Error(`Missing or truncated CAS object for "${entry.path}" during backup export.`);
      }
      await registerCas(entry.digest, bytes);
    }
  }

  const sortedHexes = Array.from(casByHex.keys()).sort();
  const casObjects = sortedHexes.map((hex) => ({
    digest: `sha256:${hex}`,
    byteLength: casByHex.get(hex)!.byteLength,
  }));

  const manifest: BackupZipManifest = {
    backup_version: BACKUP_ZIP_VERSION,
    app: 'StudyVerse Offline',
    exported_at: new Date().toISOString(),
    library: normalizedLibrary,
    game_saves: structuredClone(input.saveRecords.game_saves),
    activity_receipts: structuredClone(input.saveRecords.activity_receipts),
    legacy_projects: legacyMeta,
    universal_projects: structuredClone(input.universalProjects),
    cas_objects: casObjects,
  };

  const manifestBytes = utf8Encoder.encode(JSON.stringify(manifest));
  if (manifestBytes.byteLength > BACKUP_ZIP_LIMITS.maxManifestBytes) {
    throw new Error('Backup metadata exceeds 128 MiB limit.');
  }

  const zipInputs: StoredZipInput[] = [
    { path: 'backup.json', bytes: manifestBytes },
    ...sortedHexes.map((hex) => ({
      path: `objects/${hex}`,
      bytes: casByHex.get(hex)!,
    })),
  ];

  return buildStoredZipBlob(zipInputs);
}

export async function readBackupZipArchive(
  file: ZipReadableBlob,
): Promise<DecodedBackupZipArchive> {
  const archive = await openStoredZipArchive(file, {
    maxArchiveBytes: BACKUP_ZIP_LIMITS.maxArchiveBytes,
    maxEntries: BACKUP_ZIP_LIMITS.maxEntries,
    maxTotalUncompressedBytes: BACKUP_ZIP_LIMITS.maxArchiveBytes,
  });

  const manifestEntry = archive.getEntry('backup.json');
  if (!manifestEntry) {
    throw new Error('Invalid backup archive: missing backup.json.');
  }
  const rawJson = await archive.readEntryText(manifestEntry, BACKUP_ZIP_LIMITS.maxManifestBytes);
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Backup archive metadata is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid backup archive metadata.');
  }
  const doc = parsed as Record<string, unknown>;
  if (
    doc.backup_version !== BACKUP_ZIP_VERSION ||
    doc.app !== 'StudyVerse Offline' ||
    !Array.isArray(doc.legacy_projects) ||
    !Array.isArray(doc.universal_projects) ||
    !Array.isArray(doc.cas_objects)
  ) {
    throw new Error('Unsupported or corrupted version 5 backup archive.');
  }

  const validatedLib = FullLibraryBackupSchema.safeParse(doc.library);
  if (!validatedLib.success) {
    throw new Error('Invalid library records in version 5 backup archive.');
  }
  const library = uninstalledSessionBackupLibrary(validatedLib.data as FullLibraryBackup);
  validateSessionBackupLibrary(library);
  const saveRecords = validateSaveLibraryRecords(library, doc.game_saves, doc.activity_receipts);

  const modules = new Map((library.game_modules ?? []).map((m) => [m.id, m]));
  const expectedZipPaths = new Set<string>(['backup.json']);
  const casTable = new Map<string, number>();

  for (const obj of doc.cas_objects) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      throw new Error('Invalid CAS object entry in backup archive.');
    }
    const o = obj as Record<string, unknown>;
    if (
      typeof o.digest !== 'string' ||
      !/^sha256:[a-f0-9]{64}$/.test(o.digest) ||
      !Number.isSafeInteger(o.byteLength) ||
      (o.byteLength as number) <= 0 ||
      (o.byteLength as number) > BACKUP_ZIP_LIMITS.maxAssetFileBytes
    ) {
      throw new Error('Invalid CAS object descriptor in backup archive.');
    }
    const hex = o.digest.slice(7);
    if (casTable.has(hex)) {
      throw new Error(`Duplicate CAS object "${hex}" in backup archive.`);
    }
    const zipEntry = archive.getEntry(`objects/${hex}`);
    if (!zipEntry || zipEntry.byteLength !== o.byteLength) {
      throw new Error(`Missing or mismatched CAS object "objects/${hex}" in backup archive.`);
    }
    casTable.set(hex, o.byteLength as number);
    expectedZipPaths.add(`objects/${hex}`);
  }

  const seenModAssets = new Set<string>();
  for (const legacy of doc.legacy_projects as BackupZipLegacyProject[]) {
    if (!legacy || typeof legacy.moduleId !== 'string' || seenModAssets.has(legacy.moduleId) || !modules.get(legacy.moduleId)) {
      throw new Error('Invalid or orphaned legacy asset project in backup archive.');
    }
    seenModAssets.add(legacy.moduleId);
    for (const a of legacy.assets ?? []) {
      const hex = a.sha256;
      if (casTable.get(hex) !== a.byteLength) {
        throw new Error(`Legacy backup asset "${a.path}" missing or size mismatch in CAS objects.`);
      }
    }
  }

  for (const uni of doc.universal_projects as BackupZipUniversalProject[]) {
    if (!uni || typeof uni.moduleId !== 'string' || seenModAssets.has(uni.moduleId)) {
      throw new Error('Invalid or duplicate quota-backed asset project in backup archive.');
    }
    const mod = modules.get(uni.moduleId);
    if (!mod || mod.framework !== 'vanilla' || mod.is_builtin || mod.is_compiled_app || mod.portable_package !== undefined) {
      throw new Error('Orphaned or incompatible quota-backed asset project in backup archive.');
    }
    seenModAssets.add(uni.moduleId);
    const sourcePaths = new Set((mod.files ?? []).map((f) => canonicalizeAssetPath(f.path).toLowerCase()));
    const seenPaths = new Set<string>();
    for (const entry of uni.entries ?? []) {
      const cleanPath = canonicalizeAssetPath(entry.path);
      const lower = cleanPath.toLowerCase();
      if (sourcePaths.has(lower) || seenPaths.has(lower)) {
        throw new Error(`Backup asset "${cleanPath}" collides with source or another asset.`);
      }
      seenPaths.add(lower);
      if (!entry.digest?.startsWith('sha256:')) {
        throw new Error(`Invalid digest for backup asset "${cleanPath}".`);
      }
      const hex = entry.digest.slice(7);
      if (casTable.get(hex) !== entry.byteLength) {
        throw new Error(`Backup asset "${cleanPath}" missing or size mismatch in CAS objects.`);
      }
    }
  }

  for (const zipEntry of archive.entries) {
    if (!expectedZipPaths.has(zipEntry.path)) {
      throw new Error(`Unexpected undeclared entry "${zipEntry.path}" in backup archive.`);
    }
  }

  const normalizedManifest: BackupZipManifest = {
    ...(doc as unknown as BackupZipManifest),
    library: {
      ...library,
      game_modules: library.game_modules?.map((m) =>
        seenModAssets.has(m.id) || m.game_type === 'study_adventure' || m.game_type === 'independent'
          ? { ...m, installed: false }
          : m,
      ),
    },
    game_saves: saveRecords.game_saves,
    activity_receipts: saveRecords.activity_receipts,
  };

  return Object.freeze({
    archive,
    manifest: normalizedManifest,
    async readCasObjectBytes(sha256Hex: string, expectedByteLength: number): Promise<Uint8Array> {
      const hex = sha256Hex.startsWith('sha256:') ? sha256Hex.slice(7) : sha256Hex;
      const entry = archive.getEntry(`objects/${hex}`);
      if (!entry || entry.byteLength !== expectedByteLength) {
        throw new Error(`Missing or size-mismatched CAS object "${hex}" in backup archive.`);
      }
      const bytes = await archive.readEntryBytes(entry, BACKUP_ZIP_LIMITS.maxAssetFileBytes);
      const actualHex = await sha256HexBytes(bytes);
      if (actualHex !== hex) {
        throw new Error(`SHA-256 verification failed for backup object "${hex}". Existing library preserved.`);
      }
      return bytes;
    },
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

export function serializeModuleSourcePaths(mod: StoredGameModuleRecord | GameModuleRecord): string[] {
  return [...(mod.files ?? []).map((f) => f.path), ...(mod.entry_file ? [mod.entry_file] : [])];
}
