import { gunzipSync } from 'node:zlib';

export interface ExtractedRepoFile {
  path: string;
  content: string;
  size: number;
}

const ALLOWED_EXTENSIONS = new Set(['.js', '.jsx', '.css', '.json', '.html', '.htm']);
const IGNORED_SEGMENTS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  '.next',
  '.vite',
  'coverage',
]);

const MAX_SINGLE_FILE_BYTES = 5 * 1024 * 1024; // 5MB (supports compiled runnable apps)
const MAX_TOTAL_TEXT_BYTES = 25 * 1024 * 1024; // 25MB

function hasAllowedExtension(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot < 0) return false;
  return ALLOWED_EXTENSIONS.has(lower.slice(dot));
}

function readAsciiString(buf: Uint8Array, start: number, length: number): string {
  let end = start;
  const max = Math.min(buf.length, start + length);
  while (end < max && buf[end] !== 0) {
    end++;
  }
  return Buffer.from(buf.subarray(start, end)).toString('utf8');
}

function readOctal(buf: Uint8Array, start: number, length: number): number {
  const raw = readAsciiString(buf, start, length).trim().replace(/\0/g, '');
  if (!raw) return 0;
  const parsed = parseInt(raw, 8);
  return Number.isFinite(parsed) ? parsed : 0;
}

function isZeroBlock(buf: Uint8Array, offset: number): boolean {
  for (let i = 0; i < 512; i++) {
    if (buf[offset + i] !== 0) return false;
  }
  return true;
}

function sanitizeTarPath(rawName: string, stripTopDir: boolean): string | null {
  const cleaned = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleaned) return null;
  const segments = cleaned.split('/').filter((s) => s.length > 0 && s !== '.');
  if (segments.some((s) => s === '..')) return null;

  const trimmed = stripTopDir && segments.length > 1 ? segments.slice(1) : segments;
  if (trimmed.length === 0) return null;
  if (trimmed.some((s) => IGNORED_SEGMENTS.has(s))) return null;
  return trimmed.join('/');
}

/**
 * Extracts allowed source/manifest/runnable-app text files from a GitHub gzipped tarball buffer.
 * Rejects path traversal and caps total extracted bytes to protect server memory.
 */
export function extractFilesFromTarGz(tarGzBuffer: Uint8Array): ExtractedRepoFile[] {
  const tar = gunzipSync(tarGzBuffer);
  const files: ExtractedRepoFile[] = [];
  let totalBytes = 0;
  let offset = 0;
  let paxPath: string | null = null;

  while (offset + 512 <= tar.length) {
    if (isZeroBlock(tar, offset)) {
      break;
    }

    const namePart = readAsciiString(tar, offset, 100);
    const prefixPart = readAsciiString(tar, offset + 345, 155);
    const size = readOctal(tar, offset + 124, 12);
    const typeFlag = String.fromCharCode(tar[offset + 156] || 48);

    const dataStart = offset + 512;
    const paddedSize = Math.ceil(size / 512) * 512;
    const nextOffset = dataStart + paddedSize;
    if (nextOffset > tar.length) {
      break;
    }

    // Handle GNU LongLink ('L') or PAX extended header ('x')
    if (typeFlag === 'x' || typeFlag === 'L') {
      const metaText = Buffer.from(tar.subarray(dataStart, dataStart + size)).toString('utf8');
      if (typeFlag === 'L') {
        paxPath = metaText.replace(/\0+$/, '');
      } else {
        const match = metaText.match(/\d+\s+path=([^\n]+)/);
        if (match) {
          paxPath = match[1].trim();
        }
      }
      offset = nextOffset;
      continue;
    }

    const combinedName = paxPath ?? (prefixPart ? `${prefixPart}/${namePart}` : namePart);
    paxPath = null;

    // Regular file ('0' or '\0')
    if (typeFlag === '0' || typeFlag === '\0') {
      const relativePath = sanitizeTarPath(combinedName, true);
      if (
        relativePath &&
        hasAllowedExtension(relativePath) &&
        size > 0 &&
        size <= MAX_SINGLE_FILE_BYTES &&
        totalBytes + size <= MAX_TOTAL_TEXT_BYTES
      ) {
        const contentBytes = tar.subarray(dataStart, dataStart + size);
        // Skip binary files containing null bytes
        let hasNull = false;
        for (let i = 0; i < Math.min(contentBytes.length, 4096); i++) {
          if (contentBytes[i] === 0) {
            hasNull = true;
            break;
          }
        }
        if (!hasNull) {
          files.push({
            path: relativePath,
            content: Buffer.from(contentBytes).toString('utf8'),
            size,
          });
          totalBytes += size;
        }
      }
    }

    offset = nextOffset;
  }

  return files;
}
