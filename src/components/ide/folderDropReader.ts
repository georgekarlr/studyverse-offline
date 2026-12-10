import type { DroppedFolderEntryInput } from '../../engine/ideHelpers';
import {
  getUniversalAssetFormatCapability,
  UNIVERSAL_ASSET_MAX_FILE_BYTES,
} from '../../engine/runtime/assets/assetFormatRegistry';

const MAX_DROPPED_FILE_BYTES = 2 * 1024 * 1024;
const MAX_STRICT_IMPORT_BYTES = 10 * 1024 * 1024;
const MAX_STRICT_ENTRIES = 256;
const IDE_TEXT_EXTENSIONS = ['.js', '.css', '.json', '.html', '.htm'];

type ReadBudget = { bytes: number; entries: number };

function claimEntry(budget?: ReadBudget) {
  if (budget && ++budget.entries > MAX_STRICT_ENTRIES) {
    throw Error('Too many imported entries.');
  }
}

function isEditableTextDropPath(path: string): boolean {
  const lower = path.toLowerCase();
  return IDE_TEXT_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function isLazyResourceDropPath(path: string): boolean {
  if (isEditableTextDropPath(path)) return false;
  return Boolean(getUniversalAssetFormatCapability(path));
}

async function readStrictText(file: File, budget: ReadBudget) {
  if (
    file.size > MAX_DROPPED_FILE_BYTES ||
    (budget.bytes += file.size) > MAX_STRICT_IMPORT_BYTES
  ) {
    throw Error('Imported source exceeds the size limit.');
  }
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength !== file.size) throw Error('File changed during read.');
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

interface FileSystemEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath?: string;
}

interface FileSystemFileEntryLike extends FileSystemEntryLike {
  file: (
    successCallback: (file: File) => void,
    errorCallback?: (err: unknown) => void
  ) => void;
}

interface FileSystemDirectoryReaderLike {
  readEntries: (
    successCallback: (entries: FileSystemEntryLike[]) => void,
    errorCallback?: (err: unknown) => void
  ) => void;
}

interface FileSystemDirectoryEntryLike extends FileSystemEntryLike {
  createReader: () => FileSystemDirectoryReaderLike;
}

function getWebkitEntry(item: DataTransferItem): FileSystemEntryLike | null {
  const fn = (item as unknown as { webkitGetAsEntry?: () => FileSystemEntryLike | null })
    .webkitGetAsEntry;
  return typeof fn === 'function' ? fn.call(item) : null;
}

function cleanEntryPath(rawPath: string | undefined, fallbackName: string): string {
  const cleaned = (rawPath || fallbackName || '').replace(/^\/+/, '').trim();
  return cleaned || fallbackName;
}

function readAllDirectoryEntries(
  reader: FileSystemDirectoryReaderLike
): Promise<FileSystemEntryLike[]> {
  return new Promise((resolve, reject) => {
    const collected: FileSystemEntryLike[] = [];
    const readBatch = () => {
      reader.readEntries(
        (batch) => {
          if (!batch || batch.length === 0) {
            resolve(collected);
            return;
          }
          collected.push(...batch);
          readBatch();
        },
        (err) => reject(err)
      );
    };
    readBatch();
  });
}

function readFileEntry(entry: FileSystemFileEntryLike): Promise<File> {
  return new Promise((resolve, reject) => {
    entry.file(resolve, reject);
  });
}

async function traverseEntry(
  entry: FileSystemEntryLike,
  parentPath: string,
  out: DroppedFolderEntryInput[],
  budget?: ReadBudget
): Promise<void> {
  claimEntry(budget);
  const relPath = entry.fullPath
    ? cleanEntryPath(entry.fullPath, entry.name)
    : parentPath
    ? `${parentPath}/${entry.name}`
    : entry.name;

  if (entry.isDirectory) {
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '__MACOSX') {
      return;
    }
    out.push({ path: relPath, content: '', isDir: true });
    const dirEntry = entry as FileSystemDirectoryEntryLike;
    if (typeof dirEntry.createReader === 'function') {
      const children = await readAllDirectoryEntries(dirEntry.createReader());
      for (const child of children) {
        await traverseEntry(child, relPath, out, budget);
      }
    }
    return;
  }

  if (entry.isFile) {
    const fileEntry = entry as FileSystemFileEntryLike;
    const file = await readFileEntry(fileEntry);
    if (isLazyResourceDropPath(relPath)) {
      if (file.size <= 0 || file.size > UNIVERSAL_ASSET_MAX_FILE_BYTES) {
        throw Error('A selected asset is empty or exceeds the file size limit.');
      }
      // Keep binary/auxiliary assets lazy: do not decode into UTF-8 editor text.
      out.push({ path: relPath, content: '', isDir: false, file });
      return;
    }
    if (budget) {
      out.push({ path: relPath, content: await readStrictText(file, budget), isDir: false });
      return;
    }
    if (file.size > MAX_DROPPED_FILE_BYTES) {
      out.push({ path: relPath, content: '', isDir: false });
      return;
    }
    const content = await file.text();
    out.push({ path: relPath, content, isDir: false });
  }
}

export async function readDroppedDataTransfer(
  dataTransfer: DataTransfer,
  strict = false
): Promise<DroppedFolderEntryInput[]> {
  const rawItems = Array.from(dataTransfer.items ?? []);
  const entries: FileSystemEntryLike[] = [];
  for (const item of rawItems) {
    if (item.kind !== 'file') continue;
    const entry = getWebkitEntry(item);
    if (entry) entries.push(entry);
  }

  if (entries.length > 0) {
    const out: DroppedFolderEntryInput[] = [];
    const budget = strict ? { bytes: 0, entries: 0 } : undefined;
    for (const entry of entries) {
      await traverseEntry(entry, '', out, budget);
    }
    return out;
  }

  return readInputFileList(dataTransfer.files, strict);
}

export async function readInputFileList(
  fileList: FileList | File[] | null | undefined,
  strict = false
): Promise<DroppedFolderEntryInput[]> {
  if (!fileList || fileList.length === 0) return [];
  const files = Array.from(fileList);
  const out: DroppedFolderEntryInput[] = [];
  const budget = strict ? { bytes: 0, entries: 0 } : undefined;
  for (const file of files) {
    claimEntry(budget);
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
    const path = cleanEntryPath(rel, file.name);
    if (!path) continue;
    if (isLazyResourceDropPath(path)) {
      if (file.size <= 0 || file.size > UNIVERSAL_ASSET_MAX_FILE_BYTES) {
        throw Error('A selected asset is empty or exceeds the file size limit.');
      }
      out.push({ path, content: '', isDir: false, file });
      continue;
    }
    if (budget) {
      out.push({ path, content: await readStrictText(file, budget), isDir: false });
      continue;
    }
    if (file.size > MAX_DROPPED_FILE_BYTES) continue;
    const content = await file.text();
    out.push({ path, content, isDir: false });
  }
  return out;
}
