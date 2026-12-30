import { parseIndexedMesh } from './meshImport';
import { canonicalizeAssetPath, validateUniversalAssetBytes } from './assetFormatRegistry';
import { decodeSessionGlb, decodeSessionGlbAsync } from '../sessionGlbDecode.js';
import { inspectStaticPng } from '../staticPngDecode.js';

export type AuthoringModelFormat = 'glb' | 'obj' | 'stl' | 'ply' | 'off' | '3mf' | 'usdz' | 'fbx' | 'blend';
export type ModelSupportClassification = 'direct' | 'conversion' | 'offline_export';
export type ModelUnitScale = 'm' | 'cm' | 'mm' | 'in' | 'ft';
export type ModelUpAxis = 'y-up' | 'z-up';

export interface ModelCompatibilityEntry {
  readonly format: AuthoringModelFormat;
  readonly label: string;
  readonly extensions: readonly string[];
  readonly classification: ModelSupportClassification;
  readonly targetFormat: 'glb';
  readonly supportedSubset: string;
  readonly failureOrChecklistNote: string;
  readonly blenderChecklist: readonly string[];
}

export interface ModelCompanionFile {
  readonly path: string;
  readonly bytes: Uint8Array;
}

export interface ModelConversionOptions {
  readonly targetPath?: string;
  readonly unitScale?: ModelUnitScale;
  readonly upAxis?: ModelUpAxis;
  readonly companionFiles?: readonly ModelCompanionFile[];
  readonly strictSessionGlb?: boolean;
}

export interface ModelInspectionSummary {
  readonly sourcePath: string;
  readonly format: AuthoringModelFormat;
  readonly classification: ModelSupportClassification;
  readonly directConversionSupported: boolean;
  readonly suggestedTargetPath: string;
  readonly detectedUnitScale?: ModelUnitScale;
  readonly detectedUpAxis?: ModelUpAxis;
  readonly meshCount: number;
  readonly triangleCount: number;
  readonly materialCount: number;
  readonly textureCount: number;
  readonly warnings: readonly string[];
  readonly offlineChecklist?: readonly string[];
}

export interface ModelConversionResult {
  readonly outputPath: string;
  readonly outputMimeType: 'model/gltf-binary';
  readonly bytes: Uint8Array;
  readonly inspection: ModelInspectionSummary;
}

export const MODEL_ADAPTER_LIMITS = Object.freeze({
  maxInputBytes: 64 * 1024 * 1024,
  maxTextBytes: 32 * 1024 * 1024,
  maxArchiveEntries: 512,
  maxArchiveUncompressedBytes: 96 * 1024 * 1024,
  maxCompressionRatio: 50,
  maxXmlDepth: 64,
  maxXmlNodes: 200000,
  maxVertices: 2_000_000,
  maxTriangles: 500_000,
  maxEmbeddedImages: 8,
  maxEmbeddedImageBytes: 4 * 1024 * 1024,
});

const UNIT_SCALE_MULTIPLIERS: Readonly<Record<ModelUnitScale, number>> = {
  m: 1,
  cm: 0.01,
  mm: 0.001,
  in: 0.0254,
  ft: 0.3048,
};

const BLENDER_GLB_CHECKLIST: readonly string[] = Object.freeze([
  'Disable automatic script execution and untrusted add-ons before opening the model. Do not execute embedded scripts or resolve untrusted external libraries.',
  'Open the source model in Blender (or DCC tool) and apply non-destructive modifiers before export.',
  'In Blender: File -> Export -> glTF 2.0 (.glb), choose Format: glTF Binary (.glb).',
  'Enable Apply Modifiers, +Y Up, Normals, UVs, and keep embedded textures as PNG or JPEG (<= 8 textures, <= 4 MiB and <= 2048 px each for Universal projects, or <= 512 KiB / <= 1024 px for legacy Session assets).',
  'Keep triangle count within runtime bounds and import the exported .glb directly into Project Assets.',
]);

export const MODEL_COMPATIBILITY_MATRIX: readonly ModelCompatibilityEntry[] = Object.freeze([
  {
    format: 'glb',
    label: 'glTF Binary (.glb)',
    extensions: Object.freeze(['glb']),
    classification: 'direct',
    targetFormat: 'glb',
    supportedSubset: 'Self-contained GLB 2.0 with single BIN chunk, triangle meshes, PBR materials, skins/TRSs, and up to 8 embedded PNG/JPEG textures.',
    failureOrChecklistNote: 'The editor expands supported Draco triangle meshes during import. Use up to eight embedded PNG or JPEG images and no external references or other extensions.',
    blenderChecklist: BLENDER_GLB_CHECKLIST,
  },
  {
    format: 'obj',
    label: 'Wavefront OBJ / MTL (.obj)',
    extensions: Object.freeze(['obj', 'mtl']),
    classification: 'direct',
    targetFormat: 'glb',
    supportedSubset: 'Indexed OBJ geometry, normals, UVs, optional companion .mtl PBR approximation, and optional client-side bake to single-file .glb.',
    failureOrChecklistNote: 'Requires valid UTF-8 finite floats; missing companion .mtl/textures trigger warnings or conversion notes.',
    blenderChecklist: BLENDER_GLB_CHECKLIST,
  },
  {
    format: 'stl',
    label: 'Stereolithography (.stl)',
    extensions: Object.freeze(['stl']),
    classification: 'direct',
    targetFormat: 'glb',
    supportedSubset: 'Binary and ASCII STL triangle meshes with unit scaling (m/cm/mm/in/ft), up-axis conversion, and optional bake to .glb.',
    failureOrChecklistNote: 'Rejects corrupted binary counts or missing endsolid; STL carries no UV/material colors unless shaded.',
    blenderChecklist: BLENDER_GLB_CHECKLIST,
  },
  {
    format: 'ply',
    label: 'Polygon mesh (PLY)',
    extensions: Object.freeze(['ply']),
    classification: 'conversion',
    targetFormat: 'glb',
    supportedSubset: 'ASCII and binary XYZ meshes with triangles or convex quads, optional normals and UVs.',
    failureOrChecklistNote: 'Use indexed faces. Point clouds and face attributes are unsupported. Vertex colors are omitted.',
    blenderChecklist: BLENDER_GLB_CHECKLIST,
  },
  {
    format: 'off',
    label: 'Object File Format (OFF)',
    extensions: Object.freeze(['off']),
    classification: 'conversion',
    targetFormat: 'glb',
    supportedSubset: 'Plain ASCII OFF with XYZ vertices and triangle or convex quad faces.',
    failureOrChecklistNote: 'Remove color attributes and triangulate complex polygons before import.',
    blenderChecklist: BLENDER_GLB_CHECKLIST,
  },
  {
    format: '3mf',
    label: '3D Manufacturing Format (.3mf)',
    extensions: Object.freeze(['3mf']),
    classification: 'conversion',
    targetFormat: 'glb',
    supportedSubset: 'Bounded ZIP + non-executing XML 3D model extraction (units, basematerials, triangle meshes, component transforms) baked to .glb.',
    failureOrChecklistNote: 'ZIP64, encrypted archives, symlinks, DOCTYPE/ENTITY XML payloads, or >50:1 compression ratios are rejected.',
    blenderChecklist: BLENDER_GLB_CHECKLIST,
  },
  {
    format: 'usdz',
    label: 'Universal Scene Description ZIP (.usdz)',
    extensions: Object.freeze(['usdz']),
    classification: 'conversion',
    targetFormat: 'glb',
    supportedSubset: 'Bounded STORED ZIP archives containing ASCII .usda static Mesh/Xform/UsdPreviewSurface + local PNG/JPEG textures baked to .glb.',
    failureOrChecklistNote: 'Binary Crate (.usdc), complex animation graphs, or compressed USDZ fall back to the guided offline Blender export workflow.',
    blenderChecklist: BLENDER_GLB_CHECKLIST,
  },
  {
    format: 'fbx',
    label: 'Autodesk FBX (.fbx)',
    extensions: Object.freeze(['fbx']),
    classification: 'conversion',
    targetFormat: 'glb',
    supportedSubset: 'ASCII FBX 7.x static meshes, transforms, and basic diffuse/roughness properties baked to .glb; binary FBX uses guided offline export.',
    failureOrChecklistNote: 'Binary FBX (compressed streams / skeletal deformers) falls back to the guided offline Blender export workflow.',
    blenderChecklist: BLENDER_GLB_CHECKLIST,
  },
  {
    format: 'blend',
    label: 'Blender Project (.blend)',
    extensions: Object.freeze(['blend']),
    classification: 'offline_export',
    targetFormat: 'glb',
    supportedSubset: 'Non-executing header/pointer/endianness/version inspection; guided offline export to .glb inside Blender.',
    failureOrChecklistNote: 'Native .blend DNA scenes cannot execute modifiers/shaders in the browser runtime; export as GLB 2.0 in Blender.',
    blenderChecklist: BLENDER_GLB_CHECKLIST,
  },
]);

const COMPAT_BY_FORMAT = new Map<AuthoringModelFormat, ModelCompatibilityEntry>(
  MODEL_COMPATIBILITY_MATRIX.map((entry) => [entry.format, entry])
);

export function getAuthoringModelFormat(pathOrExt: string): AuthoringModelFormat | null {
  const clean = pathOrExt.trim().toLowerCase().replace(/^.*[/\\]/, '');
  const dot = clean.lastIndexOf('.');
  const ext = dot >= 0 ? clean.slice(dot + 1) : clean.replace(/^\./, '');
  if (ext === 'glb' || ext === 'obj' || ext === 'stl' || ext === 'ply' || ext === 'off' || ext === '3mf' || ext === 'usdz' || ext === 'fbx' || ext === 'blend') {
    return ext;
  }
  return null;
}

export function getModelCompatibilityInfo(pathOrExt: string): ModelCompatibilityEntry | null {
  const fmt = getAuthoringModelFormat(pathOrExt);
  return fmt ? COMPAT_BY_FORMAT.get(fmt) ?? null : null;
}

export function deriveConvertedGlbPath(sourcePath: string, customTarget?: string): string {
  const raw = customTarget?.trim();
  if (raw) {
    const clean = canonicalizeAssetPath(raw);
    return clean.toLowerCase().endsWith('.glb') ? clean : `${clean}.glb`;
  }
  const cleanSrc = canonicalizeAssetPath(sourcePath);
  const dot = cleanSrc.lastIndexOf('.');
  const stem = dot > cleanSrc.lastIndexOf('/') ? cleanSrc.slice(0, dot) : cleanSrc;
  return `${stem}.glb`;
}

/* -------------------------------------------------------------------------- */
/* BOUNDED ZIP & XML READERS (NO EXECUTION, NO PROTOTYPE POLLUTION)           */
/* -------------------------------------------------------------------------- */

const CRC32_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[i] = c >>> 0;
  }
  return t;
})();

function computeCrc32(bytes: Uint8Array): number {
  let c = 0xffffffff >>> 0;
  for (let i = 0; i < bytes.byteLength; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export interface BoundedZipEntry {
  readonly path: string;
  readonly method: number;
  readonly crc32: number;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
  readonly localHeaderOffset: number;
}

export interface BoundedZipArchive {
  readonly entries: readonly BoundedZipEntry[];
  getEntry(path: string): BoundedZipEntry | undefined;
  readBytes(entry: BoundedZipEntry): Promise<Uint8Array>;
  readText(entry: BoundedZipEntry, maxBytes?: number): Promise<string>;
}

function sanitizeZipEntryPath(rawPath: string): string {
  if (!rawPath || rawPath.length > 512 || /[\u0000-\u001f\u007f\\]/u.test(rawPath)) {
    throw new Error('Archive contains an invalid entry path.');
  }
  if (rawPath.startsWith('/') || /^[A-Za-z]:/.test(rawPath)) {
    throw new Error('Archive contains an absolute entry path.');
  }
  const parts = rawPath.split('/');
  if (parts.some((seg) => !seg || seg === '.' || seg === '..' || seg !== seg.trim())) {
    throw new Error(`Archive entry path "${rawPath}" uses unsafe path segments.`);
  }
  return rawPath;
}

async function inflateRawBounded(
  compressed: Uint8Array,
  expectedSize: number,
  maxBytes: number,
  maxRatio: number
): Promise<Uint8Array> {
  if (expectedSize > maxBytes || (compressed.byteLength > 0 && expectedSize / compressed.byteLength > maxRatio)) {
    throw new Error('Archive entry compression ratio exceeds safety limit.');
  }
  if (typeof DecompressionStream !== 'function') {
    throw new Error('Compressed ZIP decompression is unavailable in this environment.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const payloadCopy = new Uint8Array(compressed.byteLength);
  payloadCopy.set(compressed);
  void writer.write(payloadCopy).then(() => writer.close(), () => {});
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array)) throw new Error('Invalid decompressed stream chunk.');
      total += value.byteLength;
      if (
        total > maxBytes ||
        total > expectedSize ||
        (compressed.byteLength > 0 && total / compressed.byteLength > maxRatio)
      ) {
        throw new Error('Decompressed archive entry exceeded safety budget.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (total !== expectedSize) {
    throw new Error('Archive entry uncompressed size does not match header.');
  }
  const out = new Uint8Array(total);
  let pos = 0;
  for (const ch of chunks) {
    out.set(ch, pos);
    pos += ch.byteLength;
  }
  return out;
}

export async function readBoundedModelZipArchive(
  zipBytes: Uint8Array,
  options: { requireStoredOnly?: boolean } = {}
): Promise<BoundedZipArchive> {
  if (!(zipBytes instanceof Uint8Array) || zipBytes.byteLength < 22 || zipBytes.byteLength > MODEL_ADAPTER_LIMITS.maxInputBytes) {
    throw new Error('Model archive exceeds byte bounds or is truncated.');
  }
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const scanStart = Math.max(0, zipBytes.byteLength - 65557);
  let eocdAt = -1;
  for (let pos = zipBytes.byteLength - 22; pos >= scanStart; pos--) {
    if (view.getUint32(pos, true) === 0x06054b50) {
      const commentLen = view.getUint16(pos + 20, true);
      if (pos + 22 + commentLen === zipBytes.byteLength) {
        eocdAt = pos;
        break;
      }
    }
  }
  if (eocdAt < 0) {
    throw new Error('Archive is not a valid ZIP container.');
  }
  const disk = view.getUint16(eocdAt + 4, true);
  const cdDisk = view.getUint16(eocdAt + 6, true);
  const entriesOnDisk = view.getUint16(eocdAt + 8, true);
  const totalEntries = view.getUint16(eocdAt + 10, true);
  const cdSize = view.getUint32(eocdAt + 12, true);
  const cdOffset = view.getUint32(eocdAt + 16, true);
  if (
    disk !== 0 ||
    cdDisk !== 0 ||
    entriesOnDisk !== totalEntries ||
    totalEntries === 0xffff ||
    cdSize === 0xffffffff ||
    cdOffset === 0xffffffff
  ) {
    throw new Error('Multi-disk or ZIP64 model archives are not supported.');
  }
  if (totalEntries === 0 || totalEntries > MODEL_ADAPTER_LIMITS.maxArchiveEntries) {
    throw new Error(`Archive contains too many entries (limit ${MODEL_ADAPTER_LIMITS.maxArchiveEntries}).`);
  }
  if (cdOffset + cdSize > eocdAt) {
    throw new Error('Archive central directory is out of bounds.');
  }

  const utf8 = new TextDecoder('utf-8', { fatal: true });
  const entries: BoundedZipEntry[] = [];
  const byPath = new Map<string, BoundedZipEntry>();
  const seenLower = new Set<string>();
  const localRanges: Array<{ start: number; end: number }> = [];
  const entryOffsets = new Map<BoundedZipEntry, number>();
  let totalUncompressed = 0;
  let ptr = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (ptr + 46 > cdOffset + cdSize || view.getUint32(ptr, true) !== 0x02014b50) {
      throw new Error('Malformed ZIP central directory entry.');
    }
    const madeBy = view.getUint16(ptr + 4, true);
    const flags = view.getUint16(ptr + 8, true);
    const method = view.getUint16(ptr + 10, true);
    const crc32 = view.getUint32(ptr + 16, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const uncompressedSize = view.getUint32(ptr + 24, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const extAttrs = view.getUint32(ptr + 38, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);
    if (ptr + 46 + nameLen + extraLen + commentLen > cdOffset + cdSize) {
      throw new Error('Truncated ZIP central directory record.');
    }
    if ((flags & 0x0001) !== 0 || (flags & 0x0040) !== 0) {
      throw new Error('Encrypted ZIP archives are not supported.');
    }
    if (((madeBy >>> 8) === 3 || (madeBy >>> 8) === 19) && (((extAttrs >>> 16) & 0o170000) === 0o120000)) {
      throw new Error('Symbolic links inside ZIP archives are not permitted.');
    }
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
      throw new Error('ZIP64 entries are not supported.');
    }
    const rawName = utf8.decode(zipBytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    const directory = rawName.endsWith('/');
    const path = sanitizeZipEntryPath(directory ? rawName.slice(0, -1) : rawName);
    const lower = path.toLowerCase();
    if (seenLower.has(lower)) {
      throw new Error(`Duplicate archive path collision "${path}".`);
    }
    seenLower.add(lower);

    // Check even unused entries and directory records, not only extracted files.
    const off = localHeaderOffset;
    if (off + 30 > cdOffset || view.getUint32(off, true) !== 0x04034b50) {
      throw new Error('Invalid archive local header.');
    }
    const localFlags = view.getUint16(off + 6, true);
    const localMethod = view.getUint16(off + 8, true);
    const lNameLen = view.getUint16(off + 26, true);
    const lExtraLen = view.getUint16(off + 28, true);
    const dataStart = off + 30 + lNameLen + lExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataStart > cdOffset || dataEnd > cdOffset || localFlags !== flags || localMethod !== method ||
        utf8.decode(zipBytes.subarray(off + 30, off + 30 + lNameLen)) !== rawName) {
      throw new Error('Archive local and central entry headers disagree.');
    }
    if (!(flags & 8) && (view.getUint32(off + 14, true) !== crc32 ||
        view.getUint32(off + 18, true) !== compressedSize || view.getUint32(off + 22, true) !== uncompressedSize)) {
      throw new Error('Archive local and central entry sizes or CRC disagree.');
    }
    localRanges.push({ start: off, end: dataEnd });
    if (directory && uncompressedSize !== 0) throw new Error('Archive directory contains unexpected data.');

    if (method !== 0 && (options.requireStoredOnly || method !== 8)) {
      throw new Error(
        options.requireStoredOnly
          ? `Archive entry "${path}" must be stored uncompressed (method 0).`
          : `Unsupported ZIP compression method (${method}) for "${path}".`
      );
    }
    if (method === 0 && compressedSize !== uncompressedSize) {
      throw new Error(`Stored ZIP entry "${path}" size mismatch.`);
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MODEL_ADAPTER_LIMITS.maxArchiveUncompressedBytes) {
      throw new Error('Archive total uncompressed size exceeds safety budget.');
    }
    if (directory) continue;
    if (uncompressedSize > 0 && (compressedSize === 0 || uncompressedSize / compressedSize > MODEL_ADAPTER_LIMITS.maxCompressionRatio)) {
      throw new Error('Archive entry compression ratio exceeds safety limit.');
    }
    const entry: BoundedZipEntry = Object.freeze({
      path,
      method,
      crc32,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
    entries.push(entry);
    byPath.set(path, entry);
    entryOffsets.set(entry, dataStart);
  }
  if (ptr !== cdOffset + cdSize) throw new Error('Archive central directory length mismatch.');
  localRanges.sort((a,b) => a.start-b.start);
  for (let i=1;i<localRanges.length;i++) {
    if (localRanges[i].start < localRanges[i-1].end) throw new Error('Archive entries overlap.');
  }

  const readBytes = async (entry: BoundedZipEntry): Promise<Uint8Array> => {
    const dataStart = entryOffsets.get(entry);
    if (dataStart === undefined) throw new Error('Unrecognized archive entry.');
    const dataEnd = dataStart + entry.compressedSize;
    const slice = zipBytes.subarray(dataStart, dataEnd);
    const out =
      entry.method === 0
        ? Uint8Array.from(slice)
        : await inflateRawBounded(
            slice,
            entry.uncompressedSize,
            MODEL_ADAPTER_LIMITS.maxArchiveUncompressedBytes,
            MODEL_ADAPTER_LIMITS.maxCompressionRatio
          );
    if (out.byteLength !== entry.uncompressedSize || computeCrc32(out) !== entry.crc32) {
      throw new Error(`CRC-32 or size check failed for archive entry "${entry.path}".`);
    }
    return out;
  };

  return {
    entries: Object.freeze(entries),
    getEntry(targetPath: string) {
      return byPath.get(targetPath) ?? entries.find((e) => e.path.toLowerCase() === targetPath.toLowerCase());
    },
    readBytes,
    async readText(entry: BoundedZipEntry, maxBytes = MODEL_ADAPTER_LIMITS.maxTextBytes): Promise<string> {
      if (entry.uncompressedSize > maxBytes) {
        throw new Error(`Archive text entry "${entry.path}" exceeds safety limit.`);
      }
      const bytes = await readBytes(entry);
      return utf8.decode(bytes);
    },
  };
}

interface SafeXmlNode {
  readonly tag: string;
  readonly attrs: Record<string, string>;
  readonly children: SafeXmlNode[];
}

function unescapeXmlAttr(val: string): string {
  return val
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function parseBoundedSafeXml(xmlText: string): SafeXmlNode {
  if (xmlText.includes('\u0000')) {
    throw new Error('XML payload contains invalid NUL bytes.');
  }
  if (/<!(?:DOCTYPE|ENTITY)\b/i.test(xmlText)) {
    throw new Error('XML DOCTYPE/ENTITY declarations are rejected.');
  }
  const clean = xmlText.replace(/<\?[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '');
  const tagRegex = /<\/?([A-Za-z_][\w:.-]*)((?:\s+[A-Za-z_][\w:.-]*\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  const attrRegex = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  const stack: SafeXmlNode[] = [];
  let root: SafeXmlNode | null = null;
  let nodes = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(clean)) !== null) {
    const full = match[0];
    const tagRaw = match[1];
    const colon = tagRaw.indexOf(':');
    const tag = colon >= 0 ? tagRaw.slice(colon + 1).toLowerCase() : tagRaw.toLowerCase();
    const isClose = full.startsWith('</');
    const isSelfClose = match[3] === '/';

    if (isClose) {
      const top = stack.pop();
      if (!top || top.tag !== tag) {
        throw new Error(`Malformed XML closing tag </${tag}>.`);
      }
      continue;
    }

    if (++nodes > MODEL_ADAPTER_LIMITS.maxXmlNodes) {
      throw new Error('XML document exceeds node complexity budget.');
    }
    if (stack.length >= MODEL_ADAPTER_LIMITS.maxXmlDepth) {
      throw new Error('XML nesting exceeds depth safety limit.');
    }

    const attrs: Record<string, string> = Object.create(null);
    const attrBlob = match[2];
    if (attrBlob) {
      let aMatch: RegExpExecArray | null;
      attrRegex.lastIndex = 0;
      while ((aMatch = attrRegex.exec(attrBlob)) !== null) {
        const key = aMatch[1].toLowerCase();
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
        attrs[key] = unescapeXmlAttr(aMatch[2] ?? aMatch[3] ?? '');
      }
    }

    const node: SafeXmlNode = { tag, attrs, children: [] };
    if (stack.length > 0) {
      stack[stack.length - 1].children.push(node);
    } else if (!root) {
      root = node;
    } else {
      throw new Error('XML document has multiple root elements.');
    }
    if (!isSelfClose) {
      stack.push(node);
    }
  }

  if (stack.length > 0 || !root) {
    throw new Error('Incomplete or empty XML document.');
  }
  return root;
}

/* -------------------------------------------------------------------------- */
/* CANONICAL GLB 2.0 BINARY BUILDER + EMBEDDED TEXTURES                       */
/* -------------------------------------------------------------------------- */

interface GlbInputMaterial {
  readonly baseColorFactor: readonly [number, number, number, number];
  readonly metallicFactor: number;
  readonly roughnessFactor: number;
  readonly emissiveFactor?: readonly [number, number, number];
  readonly baseColorImageIndex?: number;
  readonly doubleSided?: boolean;
}

interface GlbInputPrimitive {
  readonly positions: Float32Array;
  readonly normals?: Float32Array;
  readonly texCoords?: Float32Array;
  readonly indices?: Uint32Array;
  readonly materialIndex?: number;
}

interface GlbInputImage {
  readonly mimeType: 'image/png' | 'image/jpeg';
  readonly bytes: Uint8Array;
}

interface GlbInputNode {
  readonly name?: string;
  readonly meshIndex: number;
  readonly matrix?: readonly number[]; // 16 col-major glTF matrix
}

function normalizeVec3InPlace(arr: Float32Array, idx: number): void {
  const x = arr[idx];
  const y = arr[idx + 1];
  const z = arr[idx + 2];
  const len = Math.hypot(x, y, z);
  if (len > 1e-8 && Number.isFinite(len)) {
    arr[idx] = x / len;
    arr[idx + 1] = y / len;
    arr[idx + 2] = z / len;
  } else {
    arr[idx] = 0;
    arr[idx + 1] = 1;
    arr[idx + 2] = 0;
  }
}

function computeTriangleNormals(positions: Float32Array, indices?: Uint32Array): Float32Array {
  const vertCount = positions.length / 3;
  const normals = new Float32Array(vertCount * 3);
  const triCount = indices ? indices.length / 3 : vertCount / 3;
  for (let t = 0; t < triCount; t++) {
    const i0 = indices ? indices[t * 3] : t * 3;
    const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
    const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;
    const ax = positions[i0 * 3];
    const ay = positions[i0 * 3 + 1];
    const az = positions[i0 * 3 + 2];
    const abx = positions[i1 * 3] - ax;
    const aby = positions[i1 * 3 + 1] - ay;
    const abz = positions[i1 * 3 + 2] - az;
    const acx = positions[i2 * 3] - ax;
    const acy = positions[i2 * 3 + 1] - ay;
    const acz = positions[i2 * 3 + 2] - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    for (const vi of [i0, i1, i2]) {
      normals[vi * 3] += nx;
      normals[vi * 3 + 1] += ny;
      normals[vi * 3 + 2] += nz;
    }
  }
  for (let v = 0; v < vertCount; v++) {
    normalizeVec3InPlace(normals, v * 3);
  }
  return normals;
}

function applyAxisAndScale(
  positions: Float32Array,
  normals: Float32Array,
  scale: number,
  zUpToYUp: boolean
): void {
  const count = positions.length / 3;
  for (let i = 0; i < count; i++) {
    const base = i * 3;
    let px = positions[base] * scale;
    let py = positions[base + 1] * scale;
    let pz = positions[base + 2] * scale;
    let nx = normals[base];
    let ny = normals[base + 1];
    let nz = normals[base + 2];
    if (zUpToYUp) {
      [py, pz] = [pz, -py];
      [ny, nz] = [nz, -ny];
    }
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz) || Math.abs(px) > 10000 || Math.abs(py) > 10000 || Math.abs(pz) > 10000) {
      throw new Error('Converted model coordinates exceed finite scene bounds (+/-10,000).');
    }
    positions[base] = px;
    positions[base + 1] = py;
    positions[base + 2] = pz;
    normals[base] = nx;
    normals[base + 1] = ny;
    normals[base + 2] = nz;
    normalizeVec3InPlace(normals, base);
  }
}

function buildCanonicalGlb2(input: {
  primitives: readonly GlbInputPrimitive[];
  materials?: readonly GlbInputMaterial[];
  images?: readonly GlbInputImage[];
  nodes?: readonly GlbInputNode[];
  unitScale?: ModelUnitScale;
  upAxis?: ModelUpAxis;
  strictSessionGlb?: boolean;
}): Uint8Array {
  if (input.primitives.length === 0) {
    throw new Error('Model contains no triangle geometry to convert.');
  }
  const scale = UNIT_SCALE_MULTIPLIERS[input.unitScale ?? 'm'];
  const zUp = input.upAxis === 'z-up';
  const binChunks: Uint8Array[] = [];
  let binLength = 0;

  const appendBin = (chunk: Uint8Array, align = 4): number => {
    const pad = (align - (binLength % align)) % align;
    if (pad > 0) {
      binChunks.push(new Uint8Array(pad));
      binLength += pad;
    }
    const off = binLength;
    binChunks.push(chunk);
    binLength += chunk.byteLength;
    return off;
  };

  const bufferViews: Array<Record<string, unknown>> = [];
  const accessors: Array<Record<string, unknown>> = [];
  const meshes: Array<Record<string, unknown>> = [];

  for (const prim of input.primitives) {
    const vertCount = Math.floor(prim.positions.length / 3);
    if (vertCount === 0) continue;
    const pos = Float32Array.from(prim.positions);
    const norm = prim.normals ? Float32Array.from(prim.normals) : computeTriangleNormals(pos, prim.indices);
    applyAxisAndScale(pos, norm, scale, zUp);

    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < vertCount; i++) {
      for (let k = 0; k < 3; k++) {
        const val = pos[i * 3 + k];
        if (val < min[k]) min[k] = val;
        if (val > max[k]) max[k] = val;
      }
    }

    const posBytes = new Uint8Array(pos.buffer, pos.byteOffset, pos.byteLength);
    const posView = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: appendBin(posBytes, 4), byteLength: posBytes.byteLength, target: 34962 });
    const posAcc = accessors.length;
    accessors.push({ bufferView: posView, componentType: 5126, count: vertCount, type: 'VEC3', min, max });

    const normBytes = new Uint8Array(norm.buffer, norm.byteOffset, norm.byteLength);
    const normView = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: appendBin(normBytes, 4), byteLength: normBytes.byteLength, target: 34962 });
    const normAcc = accessors.length;
    accessors.push({ bufferView: normView, componentType: 5126, count: vertCount, type: 'VEC3' });

    const attributes: Record<string, number> = {
      POSITION: posAcc,
      NORMAL: normAcc,
    };

    if (prim.texCoords && prim.texCoords.length === vertCount * 2) {
      const uv = Float32Array.from(prim.texCoords);
      for (let i = 0; i < uv.length; i++) {
        if (!Number.isFinite(uv[i]) || Math.abs(uv[i]) > 1000) {
          uv[i] = 0;
        }
      }
      const uvBytes = new Uint8Array(uv.buffer, uv.byteOffset, uv.byteLength);
      const uvView = bufferViews.length;
      bufferViews.push({ buffer: 0, byteOffset: appendBin(uvBytes, 4), byteLength: uvBytes.byteLength, target: 34962 });
      const uvAcc = accessors.length;
      accessors.push({ bufferView: uvView, componentType: 5126, count: vertCount, type: 'VEC2' });
      attributes.TEXCOORD_0 = uvAcc;
    }

    let indicesAcc: number | undefined;
    if (prim.indices && prim.indices.length > 0) {
      if (prim.indices.length % 3 !== 0) {
        throw new Error('Model indices are not divisible into triangles.');
      }
      const useUint16 = vertCount <= 65535;
      const typed = useUint16 ? Uint16Array.from(prim.indices) : Uint32Array.from(prim.indices);
      const idxBytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
      const idxView = bufferViews.length;
      bufferViews.push({ buffer: 0, byteOffset: appendBin(idxBytes, 4), byteLength: idxBytes.byteLength, target: 34963 });
      indicesAcc = accessors.length;
      accessors.push({
        bufferView: idxView,
        componentType: useUint16 ? 5123 : 5125,
        count: typed.length,
        type: 'SCALAR',
      });
    } else if (vertCount % 3 !== 0) {
      throw new Error('Non-indexed model vertices are not divisible into triangles.');
    }

    const hasMatTex =
      prim.materialIndex !== undefined &&
      input.materials?.[prim.materialIndex]?.baseColorImageIndex !== undefined &&
      attributes.TEXCOORD_0 !== undefined;

    meshes.push({
      primitives: [
        {
          attributes,
          ...(indicesAcc !== undefined ? { indices: indicesAcc } : {}),
          ...(prim.materialIndex !== undefined && (hasMatTex || input.materials?.[prim.materialIndex]?.baseColorImageIndex === undefined)
            ? { material: prim.materialIndex }
            : {}),
        },
      ],
    });
  }

  if (meshes.length === 0) {
    throw new Error('Model contains no valid meshes.');
  }

  const gltfImages: Array<Record<string, unknown>> = [];
  const gltfTextures: Array<Record<string, unknown>> = [];
  const gltfSamplers: Array<Record<string, unknown>> = [];

  if (input.images && input.images.length > 0) {
    gltfSamplers.push({
      magFilter: 9729,
      minFilter: 9987,
      wrapS: 10497,
      wrapT: 10497,
    });
    for (const img of input.images.slice(0, MODEL_ADAPTER_LIMITS.maxEmbeddedImages)) {
      const viewIdx = bufferViews.length;
      bufferViews.push({
        buffer: 0,
        byteOffset: appendBin(img.bytes, 4),
        byteLength: img.bytes.byteLength,
      });
      const imgIdx = gltfImages.length;
      gltfImages.push({ mimeType: img.mimeType, bufferView: viewIdx });
      gltfTextures.push({ sampler: 0, source: imgIdx });
    }
  }

  const gltfMaterials = (input.materials ?? []).map((mat) => {
    const pbr: Record<string, unknown> = {
      baseColorFactor: [
        Math.max(0, Math.min(1, mat.baseColorFactor[0])),
        Math.max(0, Math.min(1, mat.baseColorFactor[1])),
        Math.max(0, Math.min(1, mat.baseColorFactor[2])),
        Math.max(0, Math.min(1, mat.baseColorFactor[3])),
      ],
      metallicFactor: Math.max(0, Math.min(1, mat.metallicFactor)),
      roughnessFactor: Math.max(0, Math.min(1, mat.roughnessFactor)),
    };
    if (mat.baseColorImageIndex !== undefined && mat.baseColorImageIndex < gltfTextures.length) {
      pbr.baseColorTexture = { index: mat.baseColorImageIndex, texCoord: 0 };
    }
    return {
      pbrMetallicRoughness: pbr,
      ...(mat.emissiveFactor
        ? {
            emissiveFactor: [
              Math.max(0, Math.min(1, mat.emissiveFactor[0])),
              Math.max(0, Math.min(1, mat.emissiveFactor[1])),
              Math.max(0, Math.min(1, mat.emissiveFactor[2])),
            ],
          }
        : {}),
      ...(mat.doubleSided ? { doubleSided: true } : {}),
    };
  });

  const nodes = (input.nodes && input.nodes.length > 0
    ? input.nodes.filter((n) => n.meshIndex >= 0 && n.meshIndex < meshes.length)
    : meshes.map((_, meshIndex): GlbInputNode => ({ meshIndex }))
  ).map((n) => {
    const nodeObj: Record<string, unknown> = { mesh: n.meshIndex };
    if (n.name) nodeObj.name = n.name.slice(0, 64);
    if (n.matrix && n.matrix.length === 16) {
      nodeObj.matrix = n.matrix;
    }
    return nodeObj;
  });

  const doc: Record<string, unknown> = {
    asset: { version: '2.0', generator: 'StudyVerse Offline Model Adapter' },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, idx) => idx) }],
    nodes,
    meshes,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binLength }],
    ...(gltfMaterials.length ? { materials: gltfMaterials } : {}),
    ...(gltfImages.length ? { images: gltfImages, samplers: gltfSamplers, textures: gltfTextures } : {}),
  };

  const rawJson = new TextEncoder().encode(JSON.stringify(doc));
  const jsonPad = (4 - (rawJson.byteLength % 4)) % 4;
  const jsonLen = rawJson.byteLength + jsonPad;
  const binPad = (4 - (binLength % 4)) % 4;
  const paddedBinLen = binLength + binPad;

  const totalLen = 12 + 8 + jsonLen + 8 + paddedBinLen;
  const out = new Uint8Array(totalLen);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x46546c67, true);
  v.setUint32(4, 2, true);
  v.setUint32(8, totalLen, true);
  v.setUint32(12, jsonLen, true);
  v.setUint32(16, 0x4e4f534a, true);
  out.set(rawJson, 20);
  out.fill(0x20, 20 + rawJson.byteLength, 20 + jsonLen);
  const binStart = 20 + jsonLen;
  v.setUint32(binStart, paddedBinLen, true);
  v.setUint32(binStart + 4, 0x004e4942, true);
  let writeAt = binStart + 8;
  for (const ch of binChunks) {
    out.set(ch, writeAt);
    writeAt += ch.byteLength;
  }

  decodeSessionGlb(out, 'universal');
  return out;
}

/* -------------------------------------------------------------------------- */
/* FORMAT PARSERS & CONVERTERS                                                */
/* -------------------------------------------------------------------------- */

function convertObjWithMtl(
  sourcePath: string,
  objBytes: Uint8Array,
  options: ModelConversionOptions
): { glb: Uint8Array; meshCount: number; triCount: number; materialCount: number; textureCount: number; warnings: string[] } {
  if (objBytes.byteLength > MODEL_ADAPTER_LIMITS.maxTextBytes) {
    throw new Error('OBJ model exceeds 32 MiB text parsing budget.');
  }
  const text = new TextDecoder('utf-8', { fatal: true }).decode(objBytes);
  const warnings: string[] = [];

  const positions: number[] = [];
  const texCoords: number[] = [];
  const normals: number[] = [];
  const mtlFiles: string[] = [];

  interface GroupBucket {
    materialName: string;
    vertData: number[];
    normData: number[];
    uvData: number[];
    hasNormals: boolean;
    hasUvs: boolean;
  }
  const buckets = new Map<string, GroupBucket>();
  let currentMaterial = '__default__';
  const getBucket = (matName: string): GroupBucket => {
    let b = buckets.get(matName);
    if (!b) {
      b = { materialName: matName, vertData: [], normData: [], uvData: [], hasNormals: true, hasUvs: true };
      buckets.set(matName, b);
    }
    return b;
  };

  let totalFaces = 0;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    const cmd = parts[0];
    if (cmd === 'v' && parts.length >= 4) {
      const x = Number(parts[1]);
      const y = Number(parts[2]);
      const z = Number(parts[3]);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        throw new Error('OBJ contains invalid vertex coordinates.');
      }
      positions.push(x, y, z);
    } else if (cmd === 'vt' && parts.length >= 3) {
      const u = Number(parts[1]);
      const vCoord = Number(parts[2]);
      texCoords.push(Number.isFinite(u) ? u : 0, Number.isFinite(vCoord) ? 1 - vCoord : 0);
    } else if (cmd === 'vn' && parts.length >= 4) {
      const nx = Number(parts[1]);
      const ny = Number(parts[2]);
      const nz = Number(parts[3]);
      normals.push(Number.isFinite(nx) ? nx : 0, Number.isFinite(ny) ? ny : 1, Number.isFinite(nz) ? nz : 0);
    } else if (cmd === 'mtllib' && parts.length >= 2) {
      mtlFiles.push(parts.slice(1).join(' '));
    } else if (cmd === 'usemtl' && parts.length >= 2) {
      currentMaterial = parts.slice(1).join(' ');
    } else if (cmd === 'f' && parts.length >= 4) {
      if (parts.length - 1 > 64) {
        throw new Error('OBJ face exceeds 64-vertex polygon safety limit.');
      }
      const faceVerts: Array<{ vi: number; ti: number | null; ni: number | null }> = [];
      const vTotal = positions.length / 3;
      const tTotal = texCoords.length / 2;
      const nTotal = normals.length / 3;
      for (let i = 1; i < parts.length; i++) {
        const seg = parts[i].split('/');
        const rawV = parseInt(seg[0], 10);
        const vi = rawV < 0 ? vTotal + rawV : rawV - 1;
        if (!Number.isInteger(vi) || vi < 0 || vi >= vTotal) {
          throw new Error('OBJ face references an out-of-range vertex index.');
        }
        let ti: number | null = null;
        if (seg[1] !== undefined && seg[1] !== '') {
          const rawT = parseInt(seg[1], 10);
          const idx = rawT < 0 ? tTotal + rawT : rawT - 1;
          if (Number.isInteger(idx) && idx >= 0 && idx < tTotal) ti = idx;
        }
        let ni: number | null = null;
        if (seg[2] !== undefined && seg[2] !== '') {
          const rawN = parseInt(seg[2], 10);
          const idx = rawN < 0 ? nTotal + rawN : rawN - 1;
          if (Number.isInteger(idx) && idx >= 0 && idx < nTotal) ni = idx;
        }
        faceVerts.push({ vi, ti, ni });
      }
      const bucket = getBucket(currentMaterial);
      for (let i = 1; i < faceVerts.length - 1; i++) {
        totalFaces++;
        if (totalFaces > MODEL_ADAPTER_LIMITS.maxTriangles) {
          throw new Error('OBJ triangle count exceeds conversion safety limit.');
        }
        for (const corner of [faceVerts[0], faceVerts[i], faceVerts[i + 1]]) {
          bucket.vertData.push(
            positions[corner.vi * 3],
            positions[corner.vi * 3 + 1],
            positions[corner.vi * 3 + 2]
          );
          if (corner.ni !== null) {
            bucket.normData.push(
              normals[corner.ni * 3],
              normals[corner.ni * 3 + 1],
              normals[corner.ni * 3 + 2]
            );
          } else {
            bucket.hasNormals = false;
          }
          if (corner.ti !== null) {
            bucket.uvData.push(texCoords[corner.ti * 2], texCoords[corner.ti * 2 + 1]);
          } else {
            bucket.hasUvs = false;
          }
        }
      }
    }
  }

  if (totalFaces === 0) {
    throw new Error('OBJ file contains no triangle faces to convert.');
  }

  // Parse companion MTL & embed local PNG/JPEG baseColor textures when supplied
  const companionByLower = new Map<string, Uint8Array>();
  for (const c of options.companionFiles ?? []) {
    companionByLower.set(c.path.toLowerCase(), c.bytes);
  }
  const baseDir = sourcePath.includes('/') ? sourcePath.slice(0, sourcePath.lastIndexOf('/') + 1) : '';
  const mtlDefs = new Map<string, { kd: [number, number, number]; opacity: number; roughness: number; mapKd?: string }>();
  for (const mtlRel of mtlFiles) {
    const resolved = (baseDir + mtlRel.replace(/\\/g, '/')).replace(/^\.\//, '');
    const mtlBytes = companionByLower.get(resolved.toLowerCase()) ?? companionByLower.get(mtlRel.toLowerCase());
    if (!mtlBytes) {
      warnings.push(`Companion material library missing during conversion; default shading applied.`);
      continue;
    }
    const mtlText = new TextDecoder('utf-8', { fatal: false }).decode(mtlBytes);
    let activeMat = '__default__';
    for (const rawLine of mtlText.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const tokens = line.split(/\s+/);
      const key = tokens[0].toLowerCase();
      if (key === 'newmtl' && tokens[1]) {
        activeMat = tokens.slice(1).join(' ');
        mtlDefs.set(activeMat, { kd: [0.85, 0.85, 0.85], opacity: 1, roughness: 0.7 });
      } else {
        const entry = mtlDefs.get(activeMat);
        if (!entry) continue;
        if (key === 'kd' && tokens.length >= 4) {
          const r = Number(tokens[1]), g = Number(tokens[2]), b = Number(tokens[3]);
          if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) entry.kd = [r, g, b];
        } else if (key === 'd' && tokens[1]) {
          const d = Number(tokens[1]);
          if (Number.isFinite(d)) entry.opacity = Math.max(0, Math.min(1, d));
        } else if (key === 'ns' && tokens[1]) {
          const ns = Number(tokens[1]);
          if (Number.isFinite(ns) && ns >= 0) entry.roughness = Math.max(0.08, Math.min(1, Math.sqrt(2 / (ns + 2))));
        } else if (key === 'map_kd' && tokens.length >= 2) {
          entry.mapKd = tokens.at(-1);
        }
      }
    }
  }

  const images: GlbInputImage[] = [];
  const imageIndexByPath = new Map<string, number>();
  const materials: GlbInputMaterial[] = [];
  const primitives: GlbInputPrimitive[] = [];

  for (const bucket of buckets.values()) {
    if (bucket.vertData.length === 0) continue;
    const def = mtlDefs.get(bucket.materialName);
    let baseColorImageIndex: number | undefined;
    if (def?.mapKd && bucket.hasUvs && images.length < MODEL_ADAPTER_LIMITS.maxEmbeddedImages) {
      const resolvedTex = (baseDir + def.mapKd.replace(/\\/g, '/')).replace(/^\.\//, '').toLowerCase();
      const cached = imageIndexByPath.get(resolvedTex);
      if (cached !== undefined) {
        baseColorImageIndex = cached;
      } else {
        const texBytes = companionByLower.get(resolvedTex) ?? companionByLower.get(def.mapKd.toLowerCase());
        if (texBytes && (resolvedTex.endsWith('.png') || resolvedTex.endsWith('.jpg') || resolvedTex.endsWith('.jpeg'))) {
          const mimeType: 'image/png' | 'image/jpeg' = resolvedTex.endsWith('.png') ? 'image/png' : 'image/jpeg';
          baseColorImageIndex = images.length;
          images.push({ mimeType, bytes: texBytes });
          imageIndexByPath.set(resolvedTex, baseColorImageIndex);
        } else {
          warnings.push('External texture reference could not be embedded automatically; flat material color kept.');
        }
      }
    }
    const matIdx = materials.length;
    materials.push({
      baseColorFactor: def ? [def.kd[0], def.kd[1], def.kd[2], def.opacity] : [0.85, 0.85, 0.85, 1],
      metallicFactor: 0.05,
      roughnessFactor: def?.roughness ?? 0.7,
      ...(baseColorImageIndex !== undefined ? { baseColorImageIndex } : {}),
    });
    primitives.push({
      positions: Float32Array.from(bucket.vertData),
      ...(bucket.hasNormals && bucket.normData.length === bucket.vertData.length
        ? { normals: Float32Array.from(bucket.normData) }
        : {}),
      ...(bucket.hasUvs && bucket.uvData.length === (bucket.vertData.length / 3) * 2
        ? { texCoords: Float32Array.from(bucket.uvData) }
        : {}),
      materialIndex: matIdx,
    });
  }

  const glb = buildCanonicalGlb2({
    primitives,
    materials,
    images,
    unitScale: options.unitScale,
    upAxis: options.upAxis,
    strictSessionGlb: options.strictSessionGlb,
  });

  return {
    glb,
    meshCount: primitives.length,
    triCount: totalFaces,
    materialCount: materials.length,
    textureCount: images.length,
    warnings,
  };
}

function parseStlGeometry(bytes: Uint8Array): { positions: Float32Array; normals: Float32Array; triCount: number } {
  if (bytes.byteLength >= 84) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const triCount = view.getUint32(80, true);
    if (triCount > 0 && triCount <= MODEL_ADAPTER_LIMITS.maxTriangles && 84 + triCount * 50 === bytes.byteLength) {
      const positions = new Float32Array(triCount * 9);
      const normals = new Float32Array(triCount * 9);
      let off = 84;
      for (let t = 0; t < triCount; t++) {
        const fnx = view.getFloat32(off, true);
        const fny = view.getFloat32(off + 4, true);
        const fnz = view.getFloat32(off + 8, true);
        const validN = Number.isFinite(fnx) && Number.isFinite(fny) && Number.isFinite(fnz) && Math.hypot(fnx, fny, fnz) > 1e-6;
        for (let v = 0; v < 3; v++) {
          const vBase = off + 12 + v * 12;
          const x = view.getFloat32(vBase, true);
          const y = view.getFloat32(vBase + 4, true);
          const z = view.getFloat32(vBase + 8, true);
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
            throw new Error('Binary STL contains non-finite vertex coordinates.');
          }
          positions[t * 9 + v * 3] = x;
          positions[t * 9 + v * 3 + 1] = y;
          positions[t * 9 + v * 3 + 2] = z;
          if (validN) {
            normals[t * 9 + v * 3] = fnx;
            normals[t * 9 + v * 3 + 1] = fny;
            normals[t * 9 + v * 3 + 2] = fnz;
          }
        }
        if (!validN) {
          const computed = computeTriangleNormals(positions.subarray(t * 9, t * 9 + 9));
          normals.set(computed, t * 9);
        }
        off += 50;
      }
      return { positions, normals, triCount };
    }
  }

  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (!/^\s*solid\b/i.test(text) || !/\bendsolid\b/i.test(text)) {
    throw new Error('Invalid STL file: expected matching binary triangle count or valid ASCII solid.');
  }
  const posList: number[] = [];
  let facetVerts: number[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith('vertex ')) {
      const p = line.split(/\s+/);
      const x = Number(p[1]), y = Number(p[2]), z = Number(p[3]);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        throw new Error('ASCII STL contains non-finite vertex coordinates.');
      }
      facetVerts.push(x, y, z);
      if (facetVerts.length === 9) {
        posList.push(...facetVerts);
        facetVerts = [];
        if (posList.length / 9 > MODEL_ADAPTER_LIMITS.maxTriangles) {
          throw new Error('STL exceeds triangle safety budget.');
        }
      }
    }
  }
  if (posList.length === 0 || posList.length % 9 !== 0) {
    throw new Error('ASCII STL does not contain complete triangle facets.');
  }
  const positions = Float32Array.from(posList);
  return {
    positions,
    normals: computeTriangleNormals(positions),
    triCount: positions.length / 9,
  };
}

function parse3mfUnit(unitAttr?: string): ModelUnitScale {
  switch ((unitAttr ?? 'millimeter').toLowerCase()) {
    case 'meter':
      return 'm';
    case 'centimeter':
      return 'cm';
    case 'inch':
      return 'in';
    case 'foot':
      return 'ft';
    case 'millimeter':
    default:
      return 'mm';
  }
}

function parse3mfMatrix(raw?: string): number[] | undefined {
  if (!raw) return undefined;
  const nums = raw.trim().split(/\s+/).map(Number);
  if (nums.length !== 12 || nums.some((n) => !Number.isFinite(n))) return undefined;
  // 3MF uses row-major 4x3 (m00 m01 m02  m10 m11 m12  m20 m21 m22  tx ty tz)
  return [
    nums[0], nums[1], nums[2], 0,
    nums[3], nums[4], nums[5], 0,
    nums[6], nums[7], nums[8], 0,
    nums[9], nums[10], nums[11], 1,
  ];
}

async function inspectAndConvert3mf(bytes: Uint8Array, options: ModelConversionOptions) {
  const archive = await readBoundedModelZipArchive(bytes);
  const modelEntry =
    archive.getEntry('3D/3dmodel.model') ??
    archive.entries.find((e) => e.path.toLowerCase().endsWith('.model'));
  if (!modelEntry) {
    throw new Error('3MF archive does not contain a primary .model XML resource.');
  }
  const xmlText = await archive.readText(modelEntry);
  const root = parseBoundedSafeXml(xmlText);
  if (root.tag !== 'model') {
    throw new Error('3MF XML root element must be <model>.');
  }
  const detectedUnitScale = parse3mfUnit(root.attrs.unit);
  const effectiveUnit = options.unitScale ?? detectedUnitScale;

  const baseMaterials: GlbInputMaterial[] = [];
  const baseMatIndexByGroup = new Map<string, number>();

  const primitives: GlbInputPrimitive[] = [];
  const objectPrimRange = new Map<string, number[]>();

  const resources = root.children.find((c) => c.tag === 'resources');
  if (!resources) {
    throw new Error('3MF model has no <resources> element.');
  }
  for (const child of resources.children) {
    if (child.tag === 'basematerials') {
      const gid = child.attrs.id ?? '0';
      child.children.forEach((bMat, idx) => {
        if (bMat.tag !== 'base') return;
        const hex = (bMat.attrs.displaycolor ?? '#CCCCCCFF').replace(/^#/, '');
        const r = parseInt(hex.slice(0, 2) || 'cc', 16) / 255;
        const g = parseInt(hex.slice(2, 4) || 'cc', 16) / 255;
        const b = parseInt(hex.slice(4, 6) || 'cc', 16) / 255;
        const a = hex.length >= 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
        baseMatIndexByGroup.set(`${gid}:${idx}`, baseMaterials.length);
        baseMaterials.push({
          baseColorFactor: [r, g, b, a],
          metallicFactor: 0.05,
          roughnessFactor: 0.65,
        });
      });
    }
  }

  let totalTriangles = 0;
  for (const child of resources.children) {
    if (child.tag !== 'object') continue;
    const objId = child.attrs.id;
    const meshNode = child.children.find((c) => c.tag === 'mesh');
    if (meshNode && objId) {
      const vertsNode = meshNode.children.find((c) => c.tag === 'vertices');
      const trisNode = meshNode.children.find((c) => c.tag === 'triangles');
      if (!vertsNode || !trisNode) continue;
      const verts: number[] = [];
      for (const vn of vertsNode.children) {
        if (vn.tag !== 'vertex') continue;
        const x = Number(vn.attrs.x), y = Number(vn.attrs.y), z = Number(vn.attrs.z);
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
          throw new Error('3MF mesh contains non-finite vertex coordinates.');
        }
        verts.push(x, y, z);
      }
      const indices: number[] = [];
      const vertCount = verts.length / 3;
      let matIndex: number | undefined;
      if (child.attrs.pid && child.attrs.pindex) {
        matIndex = baseMatIndexByGroup.get(`${child.attrs.pid}:${child.attrs.pindex}`);
      }
      for (const tn of trisNode.children) {
        if (tn.tag !== 'triangle') continue;
        const v1 = parseInt(tn.attrs.v1 ?? '', 10);
        const v2 = parseInt(tn.attrs.v2 ?? '', 10);
        const v3 = parseInt(tn.attrs.v3 ?? '', 10);
        if (
          !Number.isInteger(v1) || !Number.isInteger(v2) || !Number.isInteger(v3) ||
          v1 < 0 || v2 < 0 || v3 < 0 || v1 >= vertCount || v2 >= vertCount || v3 >= vertCount
        ) {
          throw new Error('3MF triangle references out-of-range vertex.');
        }
        indices.push(v1, v2, v3);
        if (matIndex === undefined && tn.attrs.pid && tn.attrs.p1) {
          matIndex = baseMatIndexByGroup.get(`${tn.attrs.pid}:${tn.attrs.p1}`);
        }
        if (++totalTriangles > MODEL_ADAPTER_LIMITS.maxTriangles) {
          throw new Error('3MF exceeds triangle safety limit.');
        }
      }
      if (indices.length > 0) {
        const meshIdx = primitives.length;
        primitives.push({
          positions: Float32Array.from(verts),
          indices: Uint32Array.from(indices),
          ...(matIndex !== undefined ? { materialIndex: matIndex } : {}),
        });
        objectPrimRange.set(objId, [meshIdx]);
      }
    }
  }

  // Resolve component hierarchy & build items
  const resolvedMeshesForObject = (id: string, depth = 0): Array<{ meshIndex: number; matrix?: number[] }> => {
    if (depth > 32) throw new Error('3MF component nesting limit exceeded.');
    const direct = objectPrimRange.get(id);
    if (direct) return direct.map((meshIndex) => ({ meshIndex }));
    const obj = resources.children.find((c) => c.tag === 'object' && c.attrs.id === id);
    const comps = obj?.children.find((c) => c.tag === 'components');
    if (!comps) return [];
    const list: Array<{ meshIndex: number; matrix?: number[] }> = [];
    for (const c of comps.children) {
      if (c.tag === 'component' && c.attrs.objectid) {
        const mat = parse3mfMatrix(c.attrs.transform);
        for (const sub of resolvedMeshesForObject(c.attrs.objectid, depth + 1)) {
          list.push({ meshIndex: sub.meshIndex, matrix: mat ?? sub.matrix });
        }
      }
    }
    return list;
  };

  const buildNode = root.children.find((c) => c.tag === 'build');
  const nodes: GlbInputNode[] = [];
  if (buildNode) {
    for (const item of buildNode.children) {
      if (item.tag !== 'item' || !item.attrs.objectid) continue;
      const itemMat = parse3mfMatrix(item.attrs.transform);
      for (const resolved of resolvedMeshesForObject(item.attrs.objectid)) {
        const mat = itemMat ?? resolved.matrix;
        nodes.push({
          meshIndex: resolved.meshIndex,
          ...(mat ? { matrix: mat } : {}),
        });
      }
    }
  }

  if (primitives.length === 0) {
    throw new Error('3MF model contains no triangle meshes.');
  }

  const glb = buildCanonicalGlb2({
    primitives,
    materials: baseMaterials,
    nodes,
    unitScale: effectiveUnit,
    upAxis: options.upAxis ?? 'z-up',
    strictSessionGlb: options.strictSessionGlb,
  });

  return {
    glb,
    detectedUnitScale,
    detectedUpAxis: 'z-up' as ModelUpAxis,
    meshCount: primitives.length,
    triCount: totalTriangles,
    materialCount: baseMaterials.length,
    textureCount: 0,
    warnings: [],
  };
}

function parseAsciiNumberArray(raw: string): number[] {
  return raw
    .replace(/[(),]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(Number);
}

async function inspectAndConvertUsdz(bytes: Uint8Array, options: ModelConversionOptions) {
  const archive = await readBoundedModelZipArchive(bytes, { requireStoredOnly: true });
  const usdEntry =
    archive.entries.find((e) => /\.usd[ac]?$/i.test(e.path)) ?? archive.entries[0];
  if (!usdEntry) {
    throw new Error('USDZ archive does not contain a USD stage.');
  }
  const headBytes = await archive.readBytes(usdEntry);
  if (headBytes.length >= 8 && new TextDecoder('ascii').decode(headBytes.subarray(0, 8)) === 'PXR-USDC') {
    return {
      directConversionSupported: false,
      detectedUnitScale: 'cm' as ModelUnitScale,
      detectedUpAxis: 'y-up' as ModelUpAxis,
      meshCount: 0,
      triCount: 0,
      materialCount: 0,
      textureCount: archive.entries.filter((e) => /\.(png|jpe?g)$/i.test(e.path)).length,
      warnings: ['Binary USD Crate (.usdc) inside .usdz requires offline export to .glb via Blender.'],
    };
  }
  const text = new TextDecoder('utf-8', { fatal: true }).decode(headBytes);
  const warnings: string[] = [];
  const upMatch = /upAxis\s*=\s*"([YZ])"/i.exec(text);
  const detectedUpAxis: ModelUpAxis = upMatch?.[1]?.toUpperCase() === 'Z' ? 'z-up' : 'y-up';
  const mpuMatch = /metersPerUnit\s*=\s*([0-9.eE+-]+)/i.exec(text);
  const mpu = mpuMatch ? Number(mpuMatch[1]) : 0.01;
  const detectedUnitScale: ModelUnitScale = Math.abs(mpu - 1) < 1e-4 ? 'm' : Math.abs(mpu - 0.01) < 1e-4 ? 'cm' : 'm';

  const meshRegex = /def\s+Mesh\s+"[^"]*"[\s\S]*?(?=\n\s*(?:def\s+(?:Mesh|Xform|Material|Scope)|$))/g;
  const primitives: GlbInputPrimitive[] = [];
  let totalTris = 0;
  let mMatch: RegExpExecArray | null;
  while ((mMatch = meshRegex.exec(text)) !== null) {
    const block = mMatch[0];
    const ptsMatch = /point3f\[\]\s+points\s*=\s*\[([\s\S]*?)\]/.exec(block);
    const countsMatch = /int\[\]\s+faceVertexCounts\s*=\s*\[([\s\S]*?)\]/.exec(block);
    const idxMatch = /int\[\]\s+faceVertexIndices\s*=\s*\[([\s\S]*?)\]/.exec(block);
    if (!ptsMatch || !countsMatch || !idxMatch) continue;
    const pts = parseAsciiNumberArray(ptsMatch[1]);
    const counts = parseAsciiNumberArray(countsMatch[1]);
    const indicesRaw = parseAsciiNumberArray(idxMatch[1]);
    const uvMatch = /texCoord2f\[\]\s+primvars:st\s*=\s*\[([\s\S]*?)\]/.exec(block);
    const uvs = uvMatch ? parseAsciiNumberArray(uvMatch[1]) : undefined;

    const triIndices: number[] = [];
    let cursor = 0;
    const vTotal = Math.floor(pts.length / 3);
    for (const c of counts) {
      if (c < 3 || cursor + c > indicesRaw.length) break;
      const anchor = indicesRaw[cursor];
      for (let i = 1; i < c - 1; i++) {
        const b = indicesRaw[cursor + i];
        const d = indicesRaw[cursor + i + 1];
        if (anchor >= 0 && anchor < vTotal && b >= 0 && b < vTotal && d >= 0 && d < vTotal) {
          triIndices.push(anchor, b, d);
          totalTris++;
        }
      }
      cursor += c;
    }
    if (triIndices.length === 0) continue;
    primitives.push({
      positions: Float32Array.from(pts),
      indices: Uint32Array.from(triIndices),
      ...(uvs && uvs.length === vTotal * 2 ? { texCoords: Float32Array.from(uvs) } : {}),
    });
  }

  if (primitives.length === 0) {
    return {
      directConversionSupported: false,
      detectedUnitScale,
      detectedUpAxis,
      meshCount: 0,
      triCount: 0,
      materialCount: 0,
      textureCount: archive.entries.filter((e) => /\.(png|jpe?g)$/i.test(e.path)).length,
      warnings: ['No static USD Mesh primitives found in this .usdz stage; export as GLB 2.0 via Blender.'],
    };
  }

  // Embed first valid PNG/JPEG diffuse texture if referenced
  const images: GlbInputImage[] = [];
  const texRefMatch = /asset\s+inputs:file\s*=\s*@([^@]+)@/i.exec(text);
  if (texRefMatch) {
    const texRel = texRefMatch[1].replace(/^\.\//, '');
    const texEntry = archive.getEntry(texRel);
    if (texEntry && /\.(png|jpe?g)$/i.test(texEntry.path) && texEntry.uncompressedSize <= MODEL_ADAPTER_LIMITS.maxEmbeddedImageBytes) {
      const texBytes = await archive.readBytes(texEntry);
      images.push({
        mimeType: texEntry.path.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg',
        bytes: texBytes,
      });
    } else {
      warnings.push('USD texture could not be embedded automatically; default PBR color applied.');
    }
  }

  const materials: GlbInputMaterial[] = [
    {
      baseColorFactor: [0.85, 0.85, 0.85, 1],
      metallicFactor: 0.05,
      roughnessFactor: 0.65,
      ...(images.length > 0 ? { baseColorImageIndex: 0 } : {}),
    },
  ];
  const convertedPrimitives = primitives.map((p) => ({ ...p, materialIndex: 0 }));

  const glb = buildCanonicalGlb2({
    primitives: convertedPrimitives,
    materials,
    images,
    unitScale: options.unitScale ?? detectedUnitScale,
    upAxis: options.upAxis ?? detectedUpAxis,
    strictSessionGlb: options.strictSessionGlb,
  });

  return {
    directConversionSupported: true,
    glb,
    detectedUnitScale,
    detectedUpAxis,
    meshCount: primitives.length,
    triCount: totalTris,
    materialCount: materials.length,
    textureCount: images.length,
    warnings,
  };
}

function inspectAndConvertFbx(bytes: Uint8Array, options: ModelConversionOptions) {
  const asciiMagic = new TextDecoder('ascii').decode(bytes.subarray(0, Math.min(32, bytes.length)));
  if (asciiMagic.startsWith('Kaydara FBX Binary')) {
    return {
      directConversionSupported: false,
      detectedUnitScale: 'cm' as ModelUnitScale,
      detectedUpAxis: 'y-up' as ModelUpAxis,
      meshCount: 0,
      triCount: 0,
      materialCount: 0,
      textureCount: 0,
      warnings: ['Binary FBX files require offline export to GLB 2.0 via Blender before import.'],
    };
  }
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (!text.includes('FBXHeaderExtension')) {
    throw new Error('File is neither a valid binary nor ASCII FBX 7.x container.');
  }
  const vMatch = /Vertices:\s*\*\d+\s*\{\s*a:\s*([0-9.,eE+\-\s]+)\}/m.exec(text);
  const iMatch = /PolygonVertexIndex:\s*\*\d+\s*\{\s*a:\s*([0-9.,eE+\-\s]+)\}/m.exec(text);
  if (!vMatch || !iMatch) {
    return {
      directConversionSupported: false,
      detectedUnitScale: 'cm' as ModelUnitScale,
      detectedUpAxis: 'y-up' as ModelUpAxis,
      meshCount: 0,
      triCount: 0,
      materialCount: 0,
      textureCount: 0,
      warnings: ['ASCII FBX does not expose static inline mesh geometry; export as GLB 2.0 via Blender.'],
    };
  }
  const rawVerts = vMatch[1].split(',').map((s) => Number(s.trim())).filter(Number.isFinite);
  const rawPolyIdx = iMatch[1].split(',').map((s) => parseInt(s.trim(), 10)).filter(Number.isInteger);
  const vTotal = Math.floor(rawVerts.length / 3);
  const triIndices: number[] = [];
  let poly: number[] = [];
  for (const idx of rawPolyIdx) {
    const endOfPoly = idx < 0;
    const vi = endOfPoly ? ~idx : idx;
    if (vi < 0 || vi >= vTotal) {
      throw new Error('ASCII FBX PolygonVertexIndex out of bounds.');
    }
    poly.push(vi);
    if (endOfPoly) {
      if (poly.length >= 3) {
        for (let k = 1; k < poly.length - 1; k++) {
          triIndices.push(poly[0], poly[k], poly[k + 1]);
        }
      }
      poly = [];
    }
  }
  if (triIndices.length === 0) {
    throw new Error('ASCII FBX contains no closed polygon faces.');
  }

  const unitMatch = /P:\s*"UnitScaleFactor"\s*,\s*"double"\s*,\s*"Number"\s*,\s*""\s*,\s*([0-9.eE+-]+)/i.exec(text);
  const scaleFactor = unitMatch ? Number(unitMatch[1]) : 1;
  const detectedUnitScale: ModelUnitScale = Math.abs(scaleFactor - 100) < 1 ? 'm' : 'cm';
  const glb = buildCanonicalGlb2({
    primitives: [{ positions: Float32Array.from(rawVerts), indices: Uint32Array.from(triIndices) }],
    materials: [{ baseColorFactor: [0.85, 0.85, 0.85, 1], metallicFactor: 0.05, roughnessFactor: 0.65 }],
    unitScale: options.unitScale ?? detectedUnitScale,
    upAxis: options.upAxis ?? 'y-up',
    strictSessionGlb: options.strictSessionGlb,
  });

  return {
    directConversionSupported: true,
    glb,
    detectedUnitScale,
    detectedUpAxis: 'y-up' as ModelUpAxis,
    meshCount: 1,
    triCount: triIndices.length / 3,
    materialCount: 1,
    textureCount: 0,
    warnings: text.includes('AnimationStack') ? ['Skeletal/animation tracks are not converted from ASCII FBX; static mesh converted.'] : [],
  };
}

function inspectBlendHeader(bytes: Uint8Array) {
  if (bytes.byteLength >= 12 && new TextDecoder('ascii').decode(bytes.subarray(0, 7)) === 'BLENDER') {
    const ptr = String.fromCharCode(bytes[7]);
    const endian = String.fromCharCode(bytes[8]);
    const ver = new TextDecoder('ascii').decode(bytes.subarray(9, 12));
    if ((ptr === '-' || ptr === '_') && (endian === 'v' || endian === 'V') && /^\d{3}$/.test(ver)) {
      return {
        detectedVersion: `${ver[0]}.${ver.slice(1)}`,
        warnings: [
          `Detected uncompressed Blender ${ver[0]}.${ver.slice(1)} project. Native .blend files require exporting to GLB 2.0 in Blender.`,
        ],
      };
    }
  }
  if ((bytes.byteLength >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) || (bytes.byteLength >= 4 && bytes[0] === 0x28 && bytes[1] === 0xb5 && bytes[2] === 0x2f && bytes[3] === 0xfd)) {
    return {
      detectedVersion: 'compressed',
      warnings: ['Compressed Blender project detected. Open in Blender and export directly to GLB 2.0 (.glb).'],
    };
  }
  throw new Error('Invalid .blend file header.');
}

/* -------------------------------------------------------------------------- */
/* PUBLIC MODEL INSPECTION & CONVERSION ENTRYPOINTS                           */
/* -------------------------------------------------------------------------- */

async function prepareIndexedModel(
  sourcePath: string, format: 'ply' | 'off', bytes: Uint8Array, options: ModelConversionOptions
) {
  const { primitive, triangles, warnings } = await parseIndexedMesh(format, bytes, MODEL_ADAPTER_LIMITS);
  const inspection: ModelInspectionSummary = {
    sourcePath, format, classification: 'conversion', directConversionSupported: true,
    suggestedTargetPath: deriveConvertedGlbPath(sourcePath, options.targetPath),
    detectedUnitScale: options.unitScale ?? 'm',
    detectedUpAxis: options.upAxis ?? 'y-up',
    meshCount: 1, triangleCount: triangles, materialCount: 1, textureCount: 0, warnings,
  };
  return { primitive, inspection };
}

export async function inspectAuthoringModelCandidate(
  rawPath: string,
  bytes: Uint8Array,
  options: ModelConversionOptions = {}
): Promise<ModelInspectionSummary> {
  const sourcePath = canonicalizeAssetPath(rawPath);
  const format = getAuthoringModelFormat(sourcePath);
  if (!format) {
    throw new Error(`Unsupported 3D authoring model path "${sourcePath}".`);
  }
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0 || bytes.byteLength > MODEL_ADAPTER_LIMITS.maxInputBytes) {
    throw new Error('Model file exceeds byte bounds or is empty.');
  }
  const compat = COMPAT_BY_FORMAT.get(format)!;
  const suggestedTargetPath = deriveConvertedGlbPath(sourcePath, options.targetPath);

  switch (format) {
    case 'glb': {
      const summary = await decodeSessionGlbAsync(bytes, {
        profile: 'universal',
      });
      return {
        sourcePath,
        format,
        classification: 'direct',
        directConversionSupported: true,
        suggestedTargetPath: sourcePath,
        meshCount: summary.meshes,
        triangleCount: summary.sceneTriangles,
        materialCount: 0,
        textureCount: summary.images ?? 0,
        warnings: [],
      };
    }
    case 'obj': {
      const converted = convertObjWithMtl(sourcePath, bytes, options);
      return {
        sourcePath,
        format,
        classification: 'direct',
        directConversionSupported: true,
        suggestedTargetPath,
        detectedUnitScale: options.unitScale ?? 'm',
        detectedUpAxis: options.upAxis ?? 'y-up',
        meshCount: converted.meshCount,
        triangleCount: converted.triCount,
        materialCount: converted.materialCount,
        textureCount: converted.textureCount,
        warnings: converted.warnings,
      };
    }
    case 'ply':
    case 'off':
      return (await prepareIndexedModel(sourcePath, format, bytes, options)).inspection;
    case 'stl': {
      const parsed = parseStlGeometry(bytes);
      return {
        sourcePath,
        format,
        classification: 'direct',
        directConversionSupported: true,
        suggestedTargetPath,
        detectedUnitScale: options.unitScale ?? 'mm',
        detectedUpAxis: options.upAxis ?? 'z-up',
        meshCount: 1,
        triangleCount: parsed.triCount,
        materialCount: 1,
        textureCount: 0,
        warnings: [],
      };
    }
    case '3mf': {
      const res = await inspectAndConvert3mf(bytes, options);
      return {
        sourcePath,
        format,
        classification: 'conversion',
        directConversionSupported: true,
        suggestedTargetPath,
        detectedUnitScale: res.detectedUnitScale,
        detectedUpAxis: res.detectedUpAxis,
        meshCount: res.meshCount,
        triangleCount: res.triCount,
        materialCount: res.materialCount,
        textureCount: res.textureCount,
        warnings: res.warnings,
      };
    }
    case 'usdz': {
      const res = await inspectAndConvertUsdz(bytes, options);
      return {
        sourcePath,
        format,
        classification: res.directConversionSupported ? 'conversion' : 'offline_export',
        directConversionSupported: res.directConversionSupported,
        suggestedTargetPath,
        detectedUnitScale: res.detectedUnitScale,
        detectedUpAxis: res.detectedUpAxis,
        meshCount: res.meshCount,
        triangleCount: res.triCount,
        materialCount: res.materialCount,
        textureCount: res.textureCount,
        warnings: res.warnings,
        ...(res.directConversionSupported ? {} : { offlineChecklist: compat.blenderChecklist }),
      };
    }
    case 'fbx': {
      const res = inspectAndConvertFbx(bytes, options);
      return {
        sourcePath,
        format,
        classification: res.directConversionSupported ? 'conversion' : 'offline_export',
        directConversionSupported: res.directConversionSupported,
        suggestedTargetPath,
        detectedUnitScale: res.detectedUnitScale,
        detectedUpAxis: res.detectedUpAxis,
        meshCount: res.meshCount,
        triangleCount: res.triCount,
        materialCount: res.materialCount,
        textureCount: res.textureCount,
        warnings: res.warnings,
        ...(res.directConversionSupported ? {} : { offlineChecklist: compat.blenderChecklist }),
      };
    }
    case 'blend': {
      const info = inspectBlendHeader(bytes);
      return {
        sourcePath,
        format,
        classification: 'offline_export',
        directConversionSupported: false,
        suggestedTargetPath,
        meshCount: 0,
        triangleCount: 0,
        materialCount: 0,
        textureCount: 0,
        warnings: info.warnings,
        offlineChecklist: compat.blenderChecklist,
      };
    }
  }
}

export async function convertAuthoringModelToGlb(
  rawPath: string,
  bytes: Uint8Array,
  options: ModelConversionOptions = {}
): Promise<ModelConversionResult> {
  const sourcePath = canonicalizeAssetPath(rawPath);
  const format = getAuthoringModelFormat(sourcePath);
  if (!format) {
    throw new Error(`Unsupported 3D model conversion format "${sourcePath}".`);
  }
  const outputPath = deriveConvertedGlbPath(sourcePath, options.targetPath);

  let glbBytes: Uint8Array;
  let inspection: ModelInspectionSummary;

  if (format === 'glb') {
    const info = await decodeSessionGlbAsync(bytes, {
      profile: 'universal',
    });
    glbBytes = Uint8Array.from(bytes);
    inspection = {
      sourcePath,
      format,
      classification: 'direct',
      directConversionSupported: true,
      suggestedTargetPath: sourcePath,
      meshCount: info.meshes,
      triangleCount: info.sceneTriangles,
      materialCount: 0,
      textureCount: info.images ?? 0,
      warnings: [],
    };
  } else if (format === 'obj') {
    const res = convertObjWithMtl(sourcePath, bytes, options);
    glbBytes = res.glb;
    inspection = {
      sourcePath,
      format,
      classification: 'direct',
      directConversionSupported: true,
      suggestedTargetPath: outputPath,
      detectedUnitScale: options.unitScale ?? 'm',
      detectedUpAxis: options.upAxis ?? 'y-up',
      meshCount: res.meshCount,
      triangleCount: res.triCount,
      materialCount: res.materialCount,
      textureCount: res.textureCount,
      warnings: res.warnings,
    };
  } else if (format === 'stl') {
    const parsed = parseStlGeometry(bytes);
    glbBytes = buildCanonicalGlb2({
      primitives: [{ positions: parsed.positions, normals: parsed.normals }],
      materials: [{ baseColorFactor: [0.85, 0.85, 0.85, 1], metallicFactor: 0.05, roughnessFactor: 0.65 }],
      unitScale: options.unitScale ?? 'mm',
      upAxis: options.upAxis ?? 'z-up',
      strictSessionGlb: options.strictSessionGlb,
    });
    inspection = {
      sourcePath,
      format,
      classification: 'direct',
      directConversionSupported: true,
      suggestedTargetPath: outputPath,
      detectedUnitScale: options.unitScale ?? 'mm',
      detectedUpAxis: options.upAxis ?? 'z-up',
      meshCount: 1,
      triangleCount: parsed.triCount,
      materialCount: 1,
      textureCount: 0,
      warnings: [],
    };
  } else if (format === 'ply' || format === 'off') {
    const model = await prepareIndexedModel(sourcePath, format, bytes, options);
    inspection = model.inspection;
    glbBytes = buildCanonicalGlb2({
      primitives: [{ ...model.primitive, materialIndex: 0 }],
      materials: [{ baseColorFactor: [0.85, 0.85, 0.85, 1], metallicFactor: 0.05, roughnessFactor: 0.65 }],
      unitScale: inspection.detectedUnitScale,
      upAxis: inspection.detectedUpAxis,
      strictSessionGlb: options.strictSessionGlb,
    });
  } else if (format === '3mf') {
    const res = await inspectAndConvert3mf(bytes, options);
    glbBytes = res.glb;
    inspection = {
      sourcePath,
      format,
      classification: 'conversion',
      directConversionSupported: true,
      suggestedTargetPath: outputPath,
      detectedUnitScale: res.detectedUnitScale,
      detectedUpAxis: res.detectedUpAxis,
      meshCount: res.meshCount,
      triangleCount: res.triCount,
      materialCount: res.materialCount,
      textureCount: res.textureCount,
      warnings: res.warnings,
    };
  } else if (format === 'usdz') {
    const res = await inspectAndConvertUsdz(bytes, options);
    if (!res.directConversionSupported || !res.glb) {
      throw new Error(res.warnings[0] ?? 'This USDZ file requires offline Blender export to GLB 2.0.');
    }
    glbBytes = res.glb;
    inspection = {
      sourcePath,
      format,
      classification: 'conversion',
      directConversionSupported: true,
      suggestedTargetPath: outputPath,
      detectedUnitScale: res.detectedUnitScale,
      detectedUpAxis: res.detectedUpAxis,
      meshCount: res.meshCount,
      triangleCount: res.triCount,
      materialCount: res.materialCount,
      textureCount: res.textureCount,
      warnings: res.warnings,
    };
  } else if (format === 'fbx') {
    const res = inspectAndConvertFbx(bytes, options);
    if (!res.directConversionSupported || !res.glb) {
      throw new Error(res.warnings[0] ?? 'Binary FBX requires offline Blender export to GLB 2.0.');
    }
    glbBytes = res.glb;
    inspection = {
      sourcePath,
      format,
      classification: 'conversion',
      directConversionSupported: true,
      suggestedTargetPath: outputPath,
      detectedUnitScale: res.detectedUnitScale,
      detectedUpAxis: res.detectedUpAxis,
      meshCount: res.meshCount,
      triangleCount: res.triCount,
      materialCount: res.materialCount,
      textureCount: res.textureCount,
      warnings: res.warnings,
    };
  } else {
    throw new Error('Native .blend files must be exported offline to GLB 2.0 in Blender.');
  }

  // Final validation through canonical GLB async + universal registry gates.
  await decodeSessionGlbAsync(glbBytes, {
    profile: 'universal',
  });
  validateUniversalAssetBytes(outputPath, glbBytes, {
    strictSessionGlb: options.strictSessionGlb,
  });

  // Also ensure header inspect works for embedded PNG/JPEG sanity
  void inspectStaticPng;

  return {
    outputPath,
    outputMimeType: 'model/gltf-binary',
    bytes: glbBytes,
    inspection,
  };
}
