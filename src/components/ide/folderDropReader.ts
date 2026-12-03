import type { DroppedFolderEntryInput } from '../../engine/ideHelpers';

const MAX_DROPPED_FILE_BYTES = 2 * 1024 * 1024;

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
  out: DroppedFolderEntryInput[]
): Promise<void> {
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
        await traverseEntry(child, relPath, out);
      }
    }
    return;
  }

  if (entry.isFile) {
    const fileEntry = entry as FileSystemFileEntryLike;
    const file = await readFileEntry(fileEntry);
    if (file.size > MAX_DROPPED_FILE_BYTES) {
      out.push({ path: relPath, content: '', isDir: false });
      return;
    }
    const content = await file.text();
    out.push({ path: relPath, content, isDir: false });
  }
}

export async function readDroppedDataTransfer(
  dataTransfer: DataTransfer
): Promise<DroppedFolderEntryInput[]> {
  // Capture FileSystemEntry handles synchronously before any await clears dataTransfer.items
  const rawItems = Array.from(dataTransfer.items ?? []);
  const entries: FileSystemEntryLike[] = [];
  for (const item of rawItems) {
    if (item.kind !== 'file') continue;
    const entry = getWebkitEntry(item);
    if (entry) entries.push(entry);
  }

  if (entries.length > 0) {
    const out: DroppedFolderEntryInput[] = [];
    for (const entry of entries) {
      await traverseEntry(entry, '', out);
    }
    return out;
  }

  // Fallback for synthetic DragEvents / browsers without webkitGetAsEntry
  return readInputFileList(dataTransfer.files);
}

export async function readInputFileList(
  fileList: FileList | File[] | null | undefined
): Promise<DroppedFolderEntryInput[]> {
  if (!fileList || fileList.length === 0) return [];
  const files = Array.from(fileList);
  const out: DroppedFolderEntryInput[] = [];
  for (const file of files) {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
    const path = cleanEntryPath(rel, file.name);
    if (!path) continue;
    if (file.size > MAX_DROPPED_FILE_BYTES) continue;
    const content = await file.text();
    out.push({ path, content, isDir: false });
  }
  return out;
}
