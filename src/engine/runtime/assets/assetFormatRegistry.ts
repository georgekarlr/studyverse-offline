import { decodeSessionGlb, decodeSessionGlbAsync } from '../sessionGlbDecode.js';
import { inspectStaticPng, decodeStaticPng } from '../staticPngDecode.js';

export type UniversalAssetCategory =
  | 'image'
  | 'model'
  | 'texture'
  | 'audio'
  | 'font'
  | 'shader'
  | 'data'
  | 'wasm';

export interface AssetFormatSpec {
  readonly extension: string;
  readonly mimeType: string;
  readonly category: UniversalAssetCategory;
  readonly isText: boolean;
}

export interface AssetFormatCapability extends AssetFormatSpec {
  readonly browserVerified: boolean;
  readonly runtimeAccess: readonly ('getObjectUrl' | 'readArrayBuffer' | 'readBytes' | 'readText' | 'readJson' | 'loadTexture' | 'loadTextureBitmap' | 'loadDds' | 'loadModel' | 'loadSound')[];
  readonly notes?: string;
}

export interface ValidatedUniversalAsset {
  readonly path: string;
  readonly extension: string;
  readonly mimeType: string;
  readonly category: UniversalAssetCategory;
  readonly bytes: Uint8Array;
  readonly byteLength: number;
  readonly width?: number;
  readonly height?: number;
  readonly estimatedDecodedBytes: number;
  readonly referencedPaths: readonly string[];
  readonly sanitized?: boolean;
}

export const UNIVERSAL_ASSET_MAX_FILE_BYTES = 256 * 1024 * 1024;
export const UNIVERSAL_ASSET_MAX_IMAGE_PIXELS = 8192 * 8192;
export const UNIVERSAL_ASSET_MAX_TEXT_BYTES = 8 * 1024 * 1024;
export const UNIVERSAL_ASSET_MAX_SVG_BYTES = 2 * 1024 * 1024;
export const UNIVERSAL_ASSET_MAX_TRIANGLES = 2_000_000;

const FORMAT_SPECS: readonly AssetFormatSpec[] = [
  // Images
  { extension: 'png', mimeType: 'image/png', category: 'image', isText: false },
  { extension: 'jpg', mimeType: 'image/jpeg', category: 'image', isText: false },
  { extension: 'jpeg', mimeType: 'image/jpeg', category: 'image', isText: false },
  { extension: 'webp', mimeType: 'image/webp', category: 'image', isText: false },
  { extension: 'avif', mimeType: 'image/avif', category: 'image', isText: false },
  { extension: 'svg', mimeType: 'image/svg+xml', category: 'image', isText: true },
  // 3D Models & Buffers
  { extension: 'glb', mimeType: 'model/gltf-binary', category: 'model', isText: false },
  { extension: 'gltf', mimeType: 'model/gltf+json', category: 'model', isText: true },
  { extension: 'obj', mimeType: 'model/obj', category: 'model', isText: true },
  { extension: 'mtl', mimeType: 'text/plain', category: 'model', isText: true },
  { extension: 'stl', mimeType: 'model/stl', category: 'model', isText: false },
  { extension: 'bin', mimeType: 'application/octet-stream', category: 'model', isText: false },
  // Compressed Textures & Environments
  { extension: 'ktx2', mimeType: 'image/ktx2', category: 'texture', isText: false },
  { extension: 'dds', mimeType: 'image/vnd-ms.dds', category: 'texture', isText: false },
  { extension: 'hdr', mimeType: 'image/vnd.radiance', category: 'texture', isText: false },
  // Audio
  { extension: 'wav', mimeType: 'audio/wav', category: 'audio', isText: false },
  { extension: 'mp3', mimeType: 'audio/mpeg', category: 'audio', isText: false },
  { extension: 'ogg', mimeType: 'audio/ogg', category: 'audio', isText: false },
  { extension: 'flac', mimeType: 'audio/flac', category: 'audio', isText: false },
  // Fonts
  { extension: 'woff', mimeType: 'font/woff', category: 'font', isText: false },
  { extension: 'woff2', mimeType: 'font/woff2', category: 'font', isText: false },
  { extension: 'ttf', mimeType: 'font/ttf', category: 'font', isText: false },
  { extension: 'otf', mimeType: 'font/otf', category: 'font', isText: false },
  // Shaders, Data & WASM
  { extension: 'glsl', mimeType: 'text/plain', category: 'shader', isText: true },
  { extension: 'vert', mimeType: 'text/plain', category: 'shader', isText: true },
  { extension: 'frag', mimeType: 'text/plain', category: 'shader', isText: true },
  { extension: 'wgsl', mimeType: 'text/wgsl', category: 'shader', isText: true },
  { extension: 'json', mimeType: 'application/json', category: 'data', isText: true },
  { extension: 'wasm', mimeType: 'application/wasm', category: 'wasm', isText: false },
];

const SPEC_BY_EXT = new Map<string, AssetFormatSpec>(
  FORMAT_SPECS.map((spec) => [spec.extension, spec])
);

const UNSUPPORTED_FORMAT_REASONS: Readonly<Record<string, string>> = {
  exr: 'OpenEXR (.exr) images are not supported offline without a local EXR decoder. Use .hdr or .png instead.',
  fbx: 'FBX (.fbx) models are not directly runtime-ready. Import via the IDE model converter (ASCII FBX) or export to .glb in Blender.',
  blend: 'Blender (.blend) files are authoring projects, not runtime models. Export to self-contained .glb inside Blender before saving.',
  usdz: 'USDZ (.usdz) models must be converted to self-contained .glb in the IDE converter or exported from Blender.',
  '3mf': '3MF (.3mf) manufacturing models must be converted to .glb in the IDE model converter before runtime playback.',
  ply: 'Use the project asset picker to convert PLY meshes to GLB.',
  off: 'Use the project asset picker to convert OFF meshes to GLB.',
  dae: 'COLLADA (.dae) models are not supported offline. Convert to .glb or .gltf.',
  tga: 'Use the project asset picker to convert true-color TGA textures to PNG.',
  m4a: 'AAC/M4A (.m4a) audio is not in the cross-browser verified offline registry. Use .ogg, .mp3, .wav, or .flac.',
  aac: 'Raw AAC (.aac) audio is not supported in the verified asset registry. Use .ogg, .mp3, .wav, or .flac.',
  apng: 'Animated PNG (.apng) textures are rejected for static asset slots.',
  gif: 'GIF (.gif) images are not in the verified texture/asset registry. Use .png, .webp, or sprite sheets.',
  bmp: 'Use the project asset picker to convert uncompressed BMP textures to PNG.',
};

const FORMAT_CAPABILITY_NOTES: Readonly<Record<string, string>> = {
  svg: 'Sanitized on upload (scripts, foreignObject, inline event handlers, and external URLs stripped).',
  gltf: 'Multi-file .gltf requires all referenced relative .bin and texture files in the same project.',
  obj: 'Supports relative mtllib material files; referenced .mtl and texture maps must exist in project assets.',
  ktx2: 'KTX2 is stored as bytes only. Export raster images or compatible DDS textures before importing for rendering.',
  dds: 'PlayCanvas requires S3TC or BC compression support for DDS textures. Supply a fallback image.',
  hdr: 'Radiance RGBE environment map parsed via readArrayBuffer()/readBytes() inside WebGL/PlayCanvas games.',
  wasm: 'Compile or instantiate locally with StudyVerseAssets.compileWasm() or instantiateWasm().',
};

function runtimeAccessForSpec(spec: AssetFormatSpec): AssetFormatCapability['runtimeAccess'] {
  if (spec.extension === 'json') {
    return Object.freeze(['readJson', 'readText', 'readBytes', 'getObjectUrl']);
  }
  if (spec.isText) {
    return Object.freeze(['readText', 'readBytes', 'getObjectUrl']);
  }
  if (spec.category === 'image') {
    return Object.freeze(['loadTexture', 'loadTextureBitmap', 'getObjectUrl', 'readArrayBuffer', 'readBytes'] as const);
  }
  if (spec.extension === 'dds') {
    return Object.freeze(['loadTexture', 'loadDds', 'readArrayBuffer', 'readBytes', 'getObjectUrl'] as const);
  }
  if (spec.extension === 'glb') {
    return Object.freeze(['loadModel', 'readArrayBuffer', 'readBytes', 'getObjectUrl'] as const);
  }
  if (spec.category === 'audio') {
    return Object.freeze(['loadSound', 'getObjectUrl', 'readArrayBuffer', 'readBytes'] as const);
  }
  if (spec.category === 'font') {
    return Object.freeze(['getObjectUrl', 'readArrayBuffer', 'readBytes']);
  }
  return Object.freeze(['readArrayBuffer', 'readBytes', 'getObjectUrl']);
}

export const UNIVERSAL_ASSET_CAPABILITIES: readonly AssetFormatCapability[] = Object.freeze(
  FORMAT_SPECS.map((spec) =>
    Object.freeze({
      ...spec,
      browserVerified: spec.extension !== 'ktx2' && spec.extension !== 'dds',
      runtimeAccess: runtimeAccessForSpec(spec),
      ...(FORMAT_CAPABILITY_NOTES[spec.extension]
        ? { notes: FORMAT_CAPABILITY_NOTES[spec.extension] }
        : {}),
    })
  )
);

const CAPABILITY_BY_EXT = new Map<string, AssetFormatCapability>(
  UNIVERSAL_ASSET_CAPABILITIES.map((cap) => [cap.extension, cap])
);

export function getUniversalAssetCapabilities(): readonly AssetFormatCapability[] {
  return UNIVERSAL_ASSET_CAPABILITIES;
}

export function getUniversalAssetFormatCapability(extOrPath: string): AssetFormatCapability | null {
  const clean = extOrPath.trim().toLowerCase().replace(/^.*[/\\]/, '');
  const dot = clean.lastIndexOf('.');
  const ext = dot >= 0 ? clean.slice(dot + 1) : clean.replace(/^\./, '');
  return CAPABILITY_BY_EXT.get(ext) ?? null;
}

export function getUnsupportedFormatReason(extOrPath: string): string | null {
  const clean = extOrPath.trim().toLowerCase().replace(/^.*[/\\]/, '');
  const dot = clean.lastIndexOf('.');
  const ext = dot >= 0 ? clean.slice(dot + 1) : clean.replace(/^\./, '');
  if (!ext || SPEC_BY_EXT.has(ext)) return null;
  return (
    UNSUPPORTED_FORMAT_REASONS[ext] ??
    `Unsupported asset format ".${ext}". Supported extensions: ${SUPPORTED_UNIVERSAL_ASSET_EXTENSIONS.map((e) => '.' + e).join(', ')}.`
  );
}

export const SUPPORTED_UNIVERSAL_ASSET_EXTENSIONS: readonly string[] = Object.freeze(
  FORMAT_SPECS.map((s) => s.extension)
);

export const UNIVERSAL_ASSET_ACCEPT_ATTRIBUTE = FORMAT_SPECS.map((s) => `.${s.extension}`).join(',');

export function canonicalizeAssetPath(raw: string): string {
  const path = raw.normalize('NFC');
  if (
    !path ||
    path.length > 240 ||
    /[\\:%?#\u0000-\u001f\u007f]/u.test(path) ||
    path
      .split('/')
      .some((part) => !part || part === '.' || part === '..' || part !== part.trim())
  ) {
    throw new Error(`Invalid project-relative asset path "${raw}".`);
  }
  return path;
}

export function resolveRelativeAssetReference(baseAssetPath: string, refUri: string): string {
  const trimmed = refUri.trim();
  if (!trimmed) {
    throw new Error('Asset contains an empty referenced URI.');
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || trimmed.startsWith('//')) {
    throw new Error(`External or scheme URI "${trimmed}" is not allowed inside local assets.`);
  }
  if (trimmed.startsWith('/')) {
    throw new Error(`Root-relative asset reference "${trimmed}" is not allowed; use a relative path.`);
  }
  const baseParts = canonicalizeAssetPath(baseAssetPath).split('/');
  baseParts.pop();
  for (const part of trimmed.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (baseParts.length === 0) {
        throw new Error(`Asset reference "${trimmed}" escapes the project root.`);
      }
      baseParts.pop();
      continue;
    }
    baseParts.push(part);
  }
  return canonicalizeAssetPath(baseParts.join('/'));
}

export function getUniversalAssetFormatSpec(path: string): AssetFormatSpec {
  const canonical = canonicalizeAssetPath(path);
  const fileName = canonical.split('/').at(-1) ?? '';
  const dotIdx = fileName.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === fileName.length - 1) {
    throw new Error(`Asset "${canonical}" must include a supported file extension.`);
  }
  const ext = fileName.slice(dotIdx + 1).toLowerCase();
  const spec = SPEC_BY_EXT.get(ext);
  if (!spec) {
    const customReason = UNSUPPORTED_FORMAT_REASONS[ext];
    throw new Error(
      customReason ??
        `Unsupported asset format ".${ext}". Supported extensions: ${SUPPORTED_UNIVERSAL_ASSET_EXTENSIONS.map((e) => '.' + e).join(', ')}.`
    );
  }
  return spec;
}

function startsWithBytes(bytes: Uint8Array, sig: readonly number[], offset = 0): boolean {
  return (
    bytes.length >= offset + sig.length &&
    sig.every((value, idx) => bytes[offset + idx] === value)
  );
}

function startsWithAscii(bytes: Uint8Array, text: string, offset = 0): boolean {
  if (bytes.length < offset + text.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

function decodeUtf8Strict(bytes: Uint8Array, label: string): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error(`${label} is not valid UTF-8 text.`);
  }
}

function inspectJpegDimensions(bytes: Uint8Array): { width?: number; height?: number } {
  if (bytes.length < 4 || !startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    throw new Error('Invalid JPEG file signature.');
  }
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) break;
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) break;
    const marker = bytes[offset++];
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (offset + 2 > bytes.length) break;
    const segLen = (bytes[offset] << 8) | bytes[offset + 1];
    if (segLen < 2 || offset + segLen > bytes.length) break;
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && offset + 7 <= bytes.length) {
      const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
      const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
      if (!width || !height) throw new Error('Invalid JPEG dimensions.');
      return { width, height };
    }
    offset += segLen;
  }
  return {};
}

function inspectWebpDimensions(bytes: Uint8Array): { width?: number; height?: number } {
  if (
    bytes.length < 20 ||
    !startsWithAscii(bytes, 'RIFF', 0) ||
    !startsWithAscii(bytes, 'WEBP', 8)
  ) {
    throw new Error('Invalid WebP RIFF/WEBP header.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(4, true) + 8 !== bytes.byteLength) {
    throw new Error('Truncated or malformed WebP container size.');
  }
  if (startsWithAscii(bytes, 'VP8X', 12) && bytes.length >= 30) {
    if (bytes[20] & 2) throw new Error('Animated WebP is not supported in static image assets.');
    const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
    const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
    return { width, height };
  }
  if (startsWithAscii(bytes, 'VP8L', 12) && bytes.length >= 25) {
    const bits = view.getUint32(21, true);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }
  if (startsWithAscii(bytes, 'VP8 ', 12) && bytes.length >= 30 && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
    const width = view.getUint16(26, true) & 0x3fff;
    const height = view.getUint16(28, true) & 0x3fff;
    return { width, height };
  }
  return {};
}

function inspectAvifDimensions(bytes: Uint8Array): { width: number; height: number } {
  if (bytes.length < 16 || !startsWithAscii(bytes, 'ftyp', 4)) {
    throw new Error('Invalid AVIF ISOBMFF header.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ftypSize = view.getUint32(0, false);
  if (ftypSize < 16 || ftypSize > bytes.length || ftypSize > 4096) {
    throw new Error('Malformed AVIF ftyp box.');
  }
  const ftypAscii = new TextDecoder('ascii').decode(bytes.subarray(8, ftypSize));
  if (!ftypAscii.includes('avif') && !ftypAscii.includes('avis')) {
    throw new Error('File header is not a valid AVIF/AVIS brand.');
  }
  // Inspect ISOBMFF item properties without decoding compressed image data.
  // Reject sequences and malformed/oversized dimensions before browser decode.
  if (ftypAscii.includes('avis')) throw new Error('Animated AVIF sequences are not supported.');
  let result: {width:number;height:number}|undefined;
  let count = 0;
  function walk(start:number,end:number,depth:number):void {
    if(depth>5) throw new Error('AVIF box nesting limit exceeded.');
    while(start<end){
      if(++count>8192 || end-start<8) throw new Error('Invalid AVIF box structure.');
      const size=view.getUint32(start,false);
      if(size<8 || size>end-start) throw new Error('Unsupported AVIF box size.');
      const type=new TextDecoder('ascii').decode(bytes.subarray(start+4,start+8));
      const stop=start+size;
      if(type==='ispe'){
        if(size!==20) throw new Error('Invalid AVIF spatial extent.');
        const width=view.getUint32(start+12,false),height=view.getUint32(start+16,false);
        if(!width||!height||width>UNIVERSAL_ASSET_MAX_IMAGE_PIXELS/height) throw new Error('AVIF image exceeds decoded pixel budget.');
        if(!result||width*height>result.width*result.height) result={width,height};
      }else if(type==='meta'){
        if(size<12) throw new Error('Invalid AVIF metadata box.');
        walk(start+12,stop,depth+1);
      }else if(type==='iprp'||type==='ipco') walk(start+8,stop,depth+1);
      start=stop;
    }
  }
  walk(0,bytes.length,0);
  if(!result) throw new Error('AVIF spatial dimensions are unavailable.');
  return result;
}

export function sanitizeSvgMarkup(rawSvg: string): string {
  const trimmed = rawSvg.trim();
  if (!trimmed || !/<svg[\s>]/i.test(trimmed) || !/<\/svg>\s*$/i.test(trimmed)) {
    throw new Error('Invalid SVG document: must contain a root <svg> element.');
  }
  let clean = trimmed
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<\?xml-stylesheet[\s\S]*?\?>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<script\b[^>]*\/>/gi, '')
    .replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<foreignObject\b[^>]*\/>/gi, '')
    .replace(/<(?:iframe|embed|object|audio|video)\b[^>]*>[\s\S]*?<\/\w+>/gi, '')
    .replace(/<(?:iframe|embed|object)\b[^>]*\/>/gi, '')
    // Strip inline event handlers like onclick= / onload=
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    // Strip javascript:/vbscript:/data:text/html and external network href/src/xlink:href
    .replace(
      /\s+(?:href|xlink:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
      (_match, dq: string | undefined, sq: string | undefined) => {
        const val = (dq ?? sq ?? '').trim();
        if (
          /^(?:javascript|vbscript):/i.test(val) ||
          /^data:\s*text\/html/i.test(val) ||
          /^(?:https?:)?\/\//i.test(val)
        ) {
          return '';
        }
        return ` href="${val.replace(/"/g, '&quot;')}"`;
      }
    )
    // Neutralize external URLs or javascript expressions inside style blocks/attrs
    .replace(/expression\s*\([^)]*\)/gi, 'none')
    .replace(/@import\b[^;]*;/gi, '')
    .replace(/url\(\s*(['"]?)(?:https?:\/\/|\/\/|javascript:|vbscript:|data:text\/html)[^)]*\1\s*\)/gi, 'none');

  if (!/<svg[\s>]/i.test(clean)) {
    throw new Error('Sanitized SVG no longer contains a valid root <svg> element.');
  }
  return clean;
}

function validateAndInspectGlb(
  path: string,
  bytes: Uint8Array,
  strictSessionGlb: boolean
): { referencedPaths: string[]; estimatedDecodedBytes: number } {
  if (strictSessionGlb) {
    const info = decodeSessionGlb(bytes, 'universal');
    return {
      referencedPaths: [],
      estimatedDecodedBytes: Math.max(bytes.byteLength, (info.decodedScalars ?? 0) * 4) + (info.decodedImageBytes ?? 0),
    };
  }
  if (bytes.byteLength < 20 || !startsWithBytes(bytes, [0x67, 0x6c, 0x54, 0x46])) {
    throw new Error('Invalid GLB magic header.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint32(4, true);
  const totalLen = view.getUint32(8, true);
  const jsonLen = view.getUint32(12, true);
  const jsonType = view.getUint32(16, true);
  if (
    version !== 2 ||
    totalLen !== bytes.byteLength ||
    jsonLen === 0 || jsonLen > 1024 * 1024 ||
    jsonLen % 4 !== 0 ||
    20 + jsonLen > bytes.byteLength ||
    jsonType !== 0x4e4f534a
  ) {
    throw new Error('Malformed GLB 2.0 header or JSON chunk.');
  }
  const docText = decodeUtf8Strict(bytes.subarray(20, 20 + jsonLen), 'GLB JSON chunk');
  const doc = JSON.parse(docText) as {
    buffers?: Array<{ uri?: unknown }>;
    images?: Array<{ uri?: unknown }>;
    meshes?: unknown[];
  };
  const refs = collectGltfLocalReferences(path, doc);
  return {
    referencedPaths: refs,
    estimatedDecodedBytes: Math.min(UNIVERSAL_ASSET_MAX_FILE_BYTES * 2, bytes.byteLength * 2),
  };
}

function collectGltfLocalReferences(
  assetPath: string,
  doc: { buffers?: Array<{ uri?: unknown }>; images?: Array<{ uri?: unknown }> }
): string[] {
  const refs: string[] = [];
  for (const list of [doc.buffers ?? [], doc.images ?? []]) {
    for (const item of list) {
      if (!item || typeof item !== 'object' || item.uri === undefined) continue;
      if (typeof item.uri !== 'string') {
        throw new Error('glTF/GLB buffer or image URI must be a string.');
      }
      const uri = item.uri.trim();
      if (uri.startsWith('data:')) {
        if (!/^data:(?:application\/octet-stream|application\/gltf-buffer|image\/(?:png|jpeg|webp));base64,[A-Za-z0-9+/=]+$/i.test(uri)) {
          throw new Error('Unsupported or unsafe data URI in glTF asset.');
        }
        continue;
      }
      refs.push(resolveRelativeAssetReference(assetPath, uri));
    }
  }
  return refs;
}

function validateAndInspectGltf(
  path: string,
  bytes: Uint8Array
): { referencedPaths: string[]; estimatedDecodedBytes: number } {
  if (bytes.byteLength > UNIVERSAL_ASSET_MAX_TEXT_BYTES) {
    throw new Error('glTF JSON exceeds the maximum 8 MiB text manifest limit.');
  }
  const doc = JSON.parse(decodeUtf8Strict(bytes, 'glTF JSON')) as {
    asset?: { version?: unknown };
    buffers?: Array<{ uri?: unknown }>;
    images?: Array<{ uri?: unknown }>;
  };
  const version = String(doc?.asset?.version ?? '');
  if (!version.startsWith('2.')) {
    throw new Error(`Unsupported glTF version "${version || 'unknown'}". Only glTF 2.0 is supported.`);
  }
  const refs = collectGltfLocalReferences(path, doc);
  return { referencedPaths: refs, estimatedDecodedBytes: bytes.byteLength * 2 };
}

function validateAndInspectObj(
  path: string,
  bytes: Uint8Array
): { referencedPaths: string[]; estimatedDecodedBytes: number } {
  if (bytes.byteLength > UNIVERSAL_ASSET_MAX_TEXT_BYTES * 4) {
    throw new Error('OBJ file exceeds 32 MiB text parsing limit.');
  }
  const text = decodeUtf8Strict(bytes, 'Wavefront OBJ');
  const refs: string[] = [];
  let vertexCount = 0;
  let faceCount = 0;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    const cmd = parts[0];
    if (cmd === 'v') {
      if (parts.length < 4 || !Number.isFinite(Number(parts[1])) || !Number.isFinite(Number(parts[2])) || !Number.isFinite(Number(parts[3]))) {
        throw new Error('OBJ contains invalid non-finite vertex coordinates.');
      }
      vertexCount++;
    } else if (cmd === 'vn') {
      if (parts.length < 4 || !Number.isFinite(Number(parts[1])) || !Number.isFinite(Number(parts[2])) || !Number.isFinite(Number(parts[3]))) {
        throw new Error('OBJ contains invalid normal coordinates.');
      }
    } else if (cmd === 'vt') {
      if (parts.length < 3 || !Number.isFinite(Number(parts[1])) || !Number.isFinite(Number(parts[2]))) {
        throw new Error('OBJ contains invalid texture coordinates.');
      }
    } else if (cmd === 'f') {
      if (parts.length < 4 || parts.length - 1 > 64) {
        throw new Error('OBJ face must have between 3 and 64 vertices.');
      }
      faceCount++;
    } else if (cmd === 'mtllib') {
      const target = line.slice(7).trim();
      if (target) refs.push(resolveRelativeAssetReference(path, target));
    }
    if (vertexCount > UNIVERSAL_ASSET_MAX_TRIANGLES || faceCount > UNIVERSAL_ASSET_MAX_TRIANGLES) {
      throw new Error('OBJ mesh exceeds the 2,000,000 vertex/face safety budget.');
    }
  }
  if (vertexCount === 0 && faceCount === 0) {
    throw new Error('OBJ file contains no vertex or face definitions.');
  }
  return {
    referencedPaths: refs,
    estimatedDecodedBytes: Math.max(bytes.byteLength, vertexCount * 24 + faceCount * 16),
  };
}

function validateAndInspectMtl(path: string, bytes: Uint8Array): { referencedPaths: string[] } {
  if (bytes.byteLength > UNIVERSAL_ASSET_MAX_TEXT_BYTES) {
    throw new Error('MTL material file exceeds 8 MiB text limit.');
  }
  const text = decodeUtf8Strict(bytes, 'Wavefront MTL');
  const refs: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^(?:map_Kd|map_Ka|map_Ks|map_Bump|bump|norm|map_Roughness|map_Metallic)\s+(.+)$/i.exec(line);
    if (match) {
      const tokens = match[1].trim().split(/\s+/);
      const texRef = tokens.at(-1);
      if (texRef) refs.push(resolveRelativeAssetReference(path, texRef));
    }
  }
  return { referencedPaths: refs };
}

function validateAndInspectStl(bytes: Uint8Array): number {
  if (bytes.byteLength >= 84) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const triCount = view.getUint32(80, true);
    if (triCount > 0 && triCount <= UNIVERSAL_ASSET_MAX_TRIANGLES && 84 + triCount * 50 === bytes.byteLength) {
      for (let t = 0; t < triCount; t++) {
        const base = 84 + t * 50;
        for (let k = 0; k < 12; k++) {
          if (!Number.isFinite(view.getFloat32(base + k * 4, true))) {
            throw new Error('Binary STL contains invalid non-finite vertex or normal values.');
          }
        }
      }
      return triCount * 48;
    }
  }
  const head = new TextDecoder('ascii').decode(bytes.subarray(0, Math.min(256, bytes.length)));
  if (!/^\s*solid\b/i.test(head)) {
    throw new Error('Invalid STL file: neither matching binary triangle count nor ASCII solid header.');
  }
  const text = decodeUtf8Strict(bytes.subarray(0, Math.min(bytes.length, 32 * 1024 * 1024)), 'ASCII STL');
  if (!/endsolid/i.test(text)) {
    throw new Error('Truncated ASCII STL file (missing endsolid).');
  }
  let vertexCount = 0;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith('vertex ')) {
      const parts = line.split(/\s+/);
      if (parts.length < 4 || !Number.isFinite(Number(parts[1])) || !Number.isFinite(Number(parts[2])) || !Number.isFinite(Number(parts[3]))) {
        throw new Error('ASCII STL contains non-finite vertex coordinates.');
      }
      if (++vertexCount > UNIVERSAL_ASSET_MAX_TRIANGLES * 3) {
        throw new Error('ASCII STL exceeds vertex safety budget.');
      }
    }
  }
  if (vertexCount < 3 || vertexCount % 3 !== 0) {
    throw new Error('ASCII STL does not contain complete triangle facets.');
  }
  return bytes.byteLength;
}

function validateCompressedOrEnvTexture(
  ext: string,
  bytes: Uint8Array
): { width?: number; height?: number; estimatedDecodedBytes: number } {
  if (ext === 'ktx2') {
    const magic = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a];
    if (bytes.byteLength < 80 || !startsWithBytes(bytes, magic)) {
      throw new Error('Invalid KTX2 magic header.');
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(20, true);
    const height = Math.max(1, view.getUint32(24, true));
    const depth=view.getUint32(28,true),layers=view.getUint32(32,true),faces=view.getUint32(36,true),levels=view.getUint32(40,true);
    if (!width || width>UNIVERSAL_ASSET_MAX_IMAGE_PIXELS/height || depth>1 || layers>1 || faces!==1 || levels<1 || levels>16 || 80+levels*24>bytes.byteLength) throw new Error('Unsupported or oversized KTX2 texture.');
    for(let i=0;i<levels;i++){
      const at=80+i*24,offset=view.getBigUint64(at,true),length=view.getBigUint64(at+8,true),decoded=view.getBigUint64(at+16,true);
      if(!length||offset<BigInt(80+levels*24)||offset+length>BigInt(bytes.byteLength)||decoded>BigInt(UNIVERSAL_ASSET_MAX_IMAGE_PIXELS*16)) throw new Error('Invalid KTX2 mip level bounds.');
    }
    return {
      width,
      height,
      estimatedDecodedBytes: Math.max(bytes.byteLength, width * height * 4),
    };
  }
  if (ext === 'dds') {
    if (bytes.byteLength < 128 || !startsWithAscii(bytes, 'DDS ', 0)) {
      throw new Error('Invalid DDS magic header.');
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const dwSize = view.getUint32(4, true);
    const height = view.getUint32(12, true);
    const width = view.getUint32(16, true);
    const mipCount=Math.max(1,view.getUint32(28,true)),depth=view.getUint32(24,true),caps2=view.getUint32(112,true);
    if (dwSize !== 124 || !width || !height || width>UNIVERSAL_ASSET_MAX_IMAGE_PIXELS/height || mipCount>16 || depth>1 || caps2!==0 || view.getUint32(76,true)!==32) {
      throw new Error('Invalid DDS surface header.');
    }
    return {
      width,
      height,
      estimatedDecodedBytes: Math.max(bytes.byteLength, width * height * 4),
    };
  }
  // HDR Radiance
  const headerSlice = new TextDecoder('ascii').decode(bytes.subarray(0, Math.min(2048, bytes.length)));
  if (!headerSlice.startsWith('#?RADIANCE') && !headerSlice.startsWith('#?RGBE')) {
    throw new Error('Invalid Radiance HDR header (expected #?RADIANCE or #?RGBE).');
  }
  const dimMatch = /(?:\r?\n|^)([+-][XY])\s+(\d+)\s+([+-][XY])\s+(\d+)\r?\n/.exec(headerSlice);
  let width: number | undefined;
  let height: number | undefined;
  if (dimMatch) {
    const [, axisA, rawA, axisB, rawB] = dimMatch;
    const valA = Number(rawA);
    const valB = Number(rawB);
    if (axisA.endsWith('Y') && axisB.endsWith('X')) {
      height = valA;
      width = valB;
    } else if (axisA.endsWith('X') && axisB.endsWith('Y')) {
      width = valA;
      height = valB;
    }
  }
  if (!width || !height || width>UNIVERSAL_ASSET_MAX_IMAGE_PIXELS/height) {
    throw new Error('HDR environment image exceeds maximum 16 MP decoded resolution budget.');
  }
  return {
    width,
    height,
    estimatedDecodedBytes:
      width && height ? width * height * 16 : bytes.byteLength * 4,
  };
}

function validateAudioSignature(ext: string, bytes: Uint8Array): void {
  if (ext === 'wav') {
    if (
      bytes.byteLength < 44 ||
      !startsWithAscii(bytes, 'RIFF', 0) ||
      !startsWithAscii(bytes, 'WAVE', 8)
    ) {
      throw new Error('Invalid WAV RIFF/WAVE header.');
    }
    return;
  }
  if (ext === 'mp3') {
    const hasId3 = startsWithAscii(bytes, 'ID3', 0);
    const hasFrameSync = bytes.byteLength >= 4 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
    if (!hasId3 && !hasFrameSync) {
      throw new Error('Invalid MP3 header (missing ID3 tag or MPEG frame sync).');
    }
    return;
  }
  if (ext === 'ogg') {
    if (bytes.byteLength < 28 || !startsWithAscii(bytes, 'OggS', 0)) {
      throw new Error('Invalid Ogg Vorbis/Opus container header.');
    }
    return;
  }
  if (ext === 'flac') {
    if (bytes.byteLength < 12 || !startsWithAscii(bytes, 'fLaC', 0)) {
      throw new Error('Invalid FLAC stream header.');
    }
  }
}

function validateFontSignature(ext: string, bytes: Uint8Array): void {
  if (ext === 'woff') {
    if (bytes.byteLength < 44 || !startsWithAscii(bytes, 'wOFF', 0)) {
      throw new Error('Invalid WOFF font signature.');
    }
    return;
  }
  if (ext === 'woff2') {
    if (bytes.byteLength < 48 || !startsWithAscii(bytes, 'wOF2', 0)) {
      throw new Error('Invalid WOFF2 font signature.');
    }
    return;
  }
  if (ext === 'ttf') {
    const isSfnt = startsWithBytes(bytes, [0x00, 0x01, 0x00, 0x00]) || startsWithAscii(bytes, 'true', 0);
    if (bytes.byteLength < 12 || !isSfnt) {
      throw new Error('Invalid TrueType (.ttf) font signature.');
    }
    return;
  }
  if (ext === 'otf') {
    if (bytes.byteLength < 12 || !startsWithAscii(bytes, 'OTTO', 0)) {
      throw new Error('Invalid OpenType (.otf) font signature.');
    }
  }
}

export function validateUniversalAssetBytes(
  rawPath: string,
  rawBytes: Uint8Array,
  options: { strictSessionGlb?: boolean; maxFileBytes?: number } = {}
): ValidatedUniversalAsset {
  const path = canonicalizeAssetPath(rawPath);
  const spec = getUniversalAssetFormatSpec(path);
  const maxFileBytes = Math.min(options.maxFileBytes ?? UNIVERSAL_ASSET_MAX_FILE_BYTES, UNIVERSAL_ASSET_MAX_FILE_BYTES);
  if (!Number.isSafeInteger(maxFileBytes) || maxFileBytes <= 0) throw new Error('Invalid asset byte budget.');
  if (!(rawBytes instanceof Uint8Array) || rawBytes.byteLength === 0) {
    throw new Error(`Asset "${path}" is empty or unreadable.`);
  }
  if (rawBytes.byteLength > maxFileBytes) {
    throw new Error(`Asset "${path}" exceeds maximum file size (${maxFileBytes} bytes).`);
  }

  if (spec.extension === 'glb' && rawBytes.byteLength > 128 * 1024 * 1024)
    throw new Error('GLB exceeds 128 MiB. Split the model into separate areas.');
  if (spec.extension === 'stl' && rawBytes.byteLength > 64 * 1024 * 1024)
    throw new Error('STL exceeds 64 MiB. Convert it to GLB before importing.');
  let outBytes = rawBytes;
  let width: number | undefined;
  let height: number | undefined;
  let estimatedDecodedBytes = rawBytes.byteLength;
  let referencedPaths: string[] = [];
  let sanitized = false;

  switch (spec.extension) {
    case 'png': {
      const dims = inspectStaticPng(rawBytes);
      width = dims.width;
      height = dims.height;
      if (width * height > UNIVERSAL_ASSET_MAX_IMAGE_PIXELS) {
        throw new Error(`PNG "${path}" exceeds maximum pixel budget (${UNIVERSAL_ASSET_MAX_IMAGE_PIXELS} pixels).`);
      }
      estimatedDecodedBytes = width * height * 4;
      break;
    }
    case 'jpg':
    case 'jpeg': {
      const dims = inspectJpegDimensions(rawBytes);
      width = dims.width;
      height = dims.height;
      if (width && height) {
        if (width * height > UNIVERSAL_ASSET_MAX_IMAGE_PIXELS) {
          throw new Error(`JPEG "${path}" exceeds maximum pixel budget (${UNIVERSAL_ASSET_MAX_IMAGE_PIXELS} pixels).`);
        }
        estimatedDecodedBytes = width * height * 4;
      } else {
        throw new Error('JPEG spatial dimensions are unavailable.');
      }
      break;
    }
    case 'webp': {
      const dims = inspectWebpDimensions(rawBytes);
      width = dims.width;
      height = dims.height;
      if (width && height) {
        if (width * height > UNIVERSAL_ASSET_MAX_IMAGE_PIXELS) {
          throw new Error(`WebP "${path}" exceeds maximum pixel budget (${UNIVERSAL_ASSET_MAX_IMAGE_PIXELS} pixels).`);
        }
        estimatedDecodedBytes = width * height * 4;
      } else {
        throw new Error('WebP spatial dimensions are unavailable.');
      }
      break;
    }
    case 'avif': {
      const dims=inspectAvifDimensions(rawBytes);
      width=dims.width; height=dims.height;
      estimatedDecodedBytes=width*height*4;
      break;
    }
    case 'svg': {
      if (rawBytes.byteLength > UNIVERSAL_ASSET_MAX_SVG_BYTES) {
        throw new Error(`SVG "${path}" exceeds 2 MiB maximum markup size.`);
      }
      const rawText = decodeUtf8Strict(rawBytes, `SVG "${path}"`);
      const cleanSvg = sanitizeSvgMarkup(rawText);
      sanitized = cleanSvg !== rawText;
      outBytes = new TextEncoder().encode(cleanSvg);
      estimatedDecodedBytes = outBytes.byteLength * 2;
      break;
    }
    case 'glb': {
      const glbInfo = validateAndInspectGlb(path, rawBytes, Boolean(options.strictSessionGlb));
      referencedPaths = glbInfo.referencedPaths;
      estimatedDecodedBytes = glbInfo.estimatedDecodedBytes;
      break;
    }
    case 'gltf': {
      const gltfInfo = validateAndInspectGltf(path, rawBytes);
      referencedPaths = gltfInfo.referencedPaths;
      estimatedDecodedBytes = gltfInfo.estimatedDecodedBytes;
      break;
    }
    case 'obj': {
      const objInfo = validateAndInspectObj(path, rawBytes);
      referencedPaths = objInfo.referencedPaths;
      estimatedDecodedBytes = objInfo.estimatedDecodedBytes;
      break;
    }
    case 'mtl': {
      referencedPaths = validateAndInspectMtl(path, rawBytes).referencedPaths;
      break;
    }
    case 'stl': {
      estimatedDecodedBytes = validateAndInspectStl(rawBytes);
      break;
    }
    case 'bin': {
      estimatedDecodedBytes = rawBytes.byteLength;
      break;
    }
    case 'ktx2':
    case 'dds':
    case 'hdr': {
      const texInfo = validateCompressedOrEnvTexture(spec.extension, rawBytes);
      width = texInfo.width;
      height = texInfo.height;
      estimatedDecodedBytes = texInfo.estimatedDecodedBytes;
      break;
    }
    case 'wav':
    case 'mp3':
    case 'ogg':
    case 'flac': {
      validateAudioSignature(spec.extension, rawBytes);
      estimatedDecodedBytes = rawBytes.byteLength * 4;
      break;
    }
    case 'woff':
    case 'woff2':
    case 'ttf':
    case 'otf': {
      validateFontSignature(spec.extension, rawBytes);
      estimatedDecodedBytes = rawBytes.byteLength * 2;
      break;
    }
    case 'glsl':
    case 'vert':
    case 'frag':
    case 'wgsl': {
      if (rawBytes.byteLength > UNIVERSAL_ASSET_MAX_TEXT_BYTES) {
        throw new Error(`Shader "${path}" exceeds 8 MiB text limit.`);
      }
      const shaderText = decodeUtf8Strict(rawBytes, `Shader "${path}"`);
      if (shaderText.includes('\u0000')) {
        throw new Error(`Shader "${path}" contains unexpected NUL bytes.`);
      }
      break;
    }
    case 'json': {
      if (rawBytes.byteLength > UNIVERSAL_ASSET_MAX_TEXT_BYTES) {
        throw new Error(`JSON data "${path}" exceeds 8 MiB limit.`);
      }
      JSON.parse(decodeUtf8Strict(rawBytes, `JSON asset "${path}"`));
      break;
    }
    case 'wasm': {
      if (
        rawBytes.byteLength < 8 ||
        !startsWithBytes(rawBytes, [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00])
      ) {
        throw new Error(`WASM module "${path}" does not have a valid WebAssembly v1 header.`);
      }
      estimatedDecodedBytes = rawBytes.byteLength * 2;
      break;
    }
  }

  if ((width ?? 0) > 8192 || (height ?? 0) > 8192)
    throw new Error('Texture exceeds the maximum dimension of 8192 pixels.');
  return Object.freeze({
    path,
    extension: spec.extension,
    mimeType: spec.mimeType,
    category: spec.category,
    bytes: outBytes,
    byteLength: outBytes.byteLength,
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
    estimatedDecodedBytes,
    referencedPaths: Object.freeze(referencedPaths),
    ...(sanitized ? { sanitized: true } : {}),
  });
}

export async function validateUniversalAssetAsync(
  rawPath: string,
  rawBytes: Uint8Array,
  options: { strictSessionGlb?: boolean; maxFileBytes?: number; sha256?: string } = {}
): Promise<ValidatedUniversalAsset> {
  // The async GLB decoder below already performs the complete semantic pass,
  // including strict Session checks. Avoid a second large snapshot and decode.
  const validated = validateUniversalAssetBytes(rawPath, rawBytes,
    options.strictSessionGlb && /\.glb$/i.test(rawPath) ? { ...options, strictSessionGlb:false } : options);
  if (validated.mimeType === 'image/png' && typeof createImageBitmap === 'function') {
    const decoded = await decodeStaticPng(validated.bytes);
    if (decoded.width !== validated.width || decoded.height !== validated.height) {
      throw new Error(`PNG "${validated.path}" decoded dimensions do not match its header.`);
    }
  } else if (
    (validated.mimeType === 'image/jpeg' || validated.mimeType === 'image/webp' || validated.mimeType === 'image/avif') &&
    typeof createImageBitmap === 'function' &&
    typeof Blob === 'function'
  ) {
    let bitmap: ImageBitmap | null = null;
    try {
      const {bytes}=validated;
      const view=bytes.buffer instanceof ArrayBuffer
        ?new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength):Uint8Array.from(bytes);
      bitmap = await createImageBitmap(new Blob([view], { type: validated.mimeType }));
      if (
        (validated.width !== undefined && bitmap.width !== validated.width) ||
        (validated.height !== undefined && bitmap.height !== validated.height)
      ) {
        throw new Error(`Image "${validated.path}" decoded dimensions do not match its header.`);
      }
    } finally {
      try {
        bitmap?.close?.();
      } catch {}
    }
  } else if (validated.mimeType === 'model/gltf-binary') {
    const info = await decodeSessionGlbAsync(validated.bytes, {
      // This registry serves Universal projects, including strict Session projects.
      profile: 'universal',
      sha256: options.sha256,
    });
    if (options.strictSessionGlb) {
      return Object.freeze({ ...validated, estimatedDecodedBytes:
        Math.max(validated.byteLength,(info.decodedScalars ?? 0)*4)+(info.decodedImageBytes ?? 0) });
    }
  }
  return validated;
}

export async function validateUniversalAssetBatchAsync(
  items: ReadonlyArray<{ readonly path: string; readonly bytes: Uint8Array; readonly sha256?: string }>,
  options: { strictSessionGlb?: boolean; maxFileBytes?: number; concurrency?: number } = {}
): Promise<readonly ValidatedUniversalAsset[]> {
  // Serialize potentially large decoders. Even a small compressed raster may occupy 256 MiB.
  const heavy = items.some(i => i.bytes.byteLength > 32 * 1024 * 1024 || /\.(png|webp|avif|jpe?g|glb)$/i.test(i.path));
  const limit = heavy ? 1 : Math.max(1, Math.min(2, options.concurrency ?? 2));
  const results: ValidatedUniversalAsset[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      const item = items[idx];
      results[idx] = await validateUniversalAssetAsync(item.path, item.bytes, {
        strictSessionGlb: options.strictSessionGlb,
        maxFileBytes: options.maxFileBytes,
        sha256: item.sha256,
      });
    }
  });
  await Promise.all(workers);
  return Object.freeze(results);
}

export function validateAssetReferenceGraph(
  validatedAssets: readonly ValidatedUniversalAsset[]
): void {
  const byLowerPath = new Set<string>();
  const exactPaths = new Set<string>();
  for (const asset of validatedAssets) {
    const path = canonicalizeAssetPath(asset.path);
    if (byLowerPath.has(path.toLowerCase())) throw new Error(`Duplicate asset path: ${path}.`);
    byLowerPath.add(path.toLowerCase());
    exactPaths.add(path);
  }
  for (const asset of validatedAssets) {
    for (const ref of asset.referencedPaths) {
      if (!exactPaths.has(ref)) {
        throw new Error(
          `Asset "${asset.path}" references missing local resource "${ref}". Include "${ref}" in the project assets.`
        );
      }
    }
  }
}
