// A02 conservative semantic decoder for the self-contained GLB subset.
// Embedded PNG/JPEG images use explicit header inspection + bounded async raster decode verification.
import {
  GLB_VALIDATOR_VERSION,
  inspectSessionGlb,
  UNIVERSAL_SESSION_GLB_LIMITS,
} from './sessionGlbPreflight.js';
import { decodeStaticPng } from './staticPngDecode.js';

const sizes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const widths = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const fail = m => { throw Error('Session model: ' + m); };
const bounded = (n, max = 1000000) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= max;
const vector = (v, n, max = 1000000) => Array.isArray(v) && v.length === n && v.every(x => bounded(x, max));
const unit = v => Math.abs(Math.hypot(...v) - 1) < 0.02;
const fraction = n => bounded(n, 1) && n >= 0;

function read(view, at, type) {
  switch (type) {
    case 5120: return view.getInt8(at);
    case 5121: return view.getUint8(at);
    case 5122: return view.getInt16(at, true);
    case 5123: return view.getUint16(at, true);
    case 5125: return view.getUint32(at, true);
    case 5126: return view.getFloat32(at, true);
    default: fail('Unknown component.');
  }
}

function normalized(x, type) {
  return type === 5120 ? Math.max(-1, x / 127) : type === 5121 ? x / 255 : type === 5122 ? Math.max(-1, x / 32767) : type === 5123 ? x / 65535 : x;
}

// Preserve exact integers and normalized values. Float components already
// come from 32-bit storage, so widening them doubles the temporary footprint.
const componentArrays = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array,
  5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const validationCache = new Map();
const MAX_VALIDATION_CACHE_ENTRIES = 64;

function rememberValidation(cacheKey, summary) {
  if (!cacheKey) return summary;
  if (validationCache.has(cacheKey)) validationCache.delete(cacheKey);
  else if (validationCache.size >= MAX_VALIDATION_CACHE_ENTRIES) {
    const oldest = validationCache.keys().next().value;
    if (oldest !== undefined) validationCache.delete(oldest);
  }
  validationCache.set(cacheKey, summary);
  return summary;
}

function snapshotGlb(bytes, profile) {
  if (profile !== 'legacy' && profile !== 'universal') fail('Unsupported validation profile.');
  const maxBytes = profile === 'universal' ? UNIVERSAL_SESSION_GLB_LIMITS.maxBytes : 1024 * 1024;
  if (!(bytes instanceof Uint8Array) || bytes.length > maxBytes) fail('Invalid byte budget.');
  return Uint8Array.from(bytes);
}

// Synchronous structural/semantic inspection is not final texture acceptance.
export function decodeSessionGlb(bytes, profile = 'legacy') {
  return inspectOwnedGlb(snapshotGlb(bytes, profile), profile);
}

function inspectOwnedGlb(raw, profile) {
  const summary = inspectSessionGlb(raw, {}, profile);
  const v = new DataView(raw.buffer);
  const jsonLength = v.getUint32(12, true);
  const bin = 28 + jsonLength;
  const doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw.subarray(20, 20 + jsonLength)));
  const accessors = doc.accessors ?? [], views = doc.bufferViews ?? [], nodes = doc.nodes ?? [], meshes = doc.meshes ?? [], skins = doc.skins ?? [];
  const decoded = accessors.map(a => {
    if ((a.normalized !== undefined && typeof a.normalized !== 'boolean') || (a.normalized && ![5120, 5121, 5122, 5123].includes(a.componentType))) {
      fail('Invalid normalization.');
    }
    const w = widths[a.type], size = sizes[a.componentType], view = views[a.bufferView], stride = view.byteStride ?? w * size, start = bin + (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const Storage = a.normalized ? Float64Array : componentArrays[a.componentType];
    const data = new Storage(a.count * w);
    const lo = Array(w).fill(Infinity), hi = Array(w).fill(-Infinity);
    for (let i = 0; i < a.count; i++) {
      for (let j = 0; j < w; j++) {
        const x = read(v, start + i * stride + j * size, a.componentType);
        if (!Number.isFinite(x) || (a.componentType === 5126 && !bounded(x))) fail('Nonfinite or excessive accessor value.');
        lo[j] = Math.min(lo[j], x);
        hi[j] = Math.max(hi[j], x);
        data[i * w + j] = a.normalized ? normalized(x, a.componentType) : x;
      }
    }
    for (const [key, actual] of [['min', lo], ['max', hi]]) {
      if (a[key] !== undefined) {
        if (!vector(a[key], w, 4294967295) || a[key].some((x, j) => Math.abs(x - actual[j]) > Math.max(1e-5, Math.abs(actual[j]) * 1e-6))) {
          fail('Accessor bounds mismatch.');
        }
      }
    }
    return { a, w, data };
  });
  const get = i => decoded[i];
  const rows = (d, fn) => {
    for (let i = 0; i < d.a.count; i++) {
      if (!fn(d.data.subarray(i * d.w, (i + 1) * d.w))) fail('Invalid decoded attribute or animation value.');
    }
  };
  // Avoid a temporary typed array and callback per vertex in common mesh channels.
  function checkRange(d, limit) {
    for (let i = 0; i < d.data.length; i++) {
      if (!bounded(d.data[i], limit)) fail('Invalid decoded attribute or animation value.');
    }
  }
  function checkDirections(d) {
    const values = d.data;
    for (let i = 0; i < values.length; i += d.w) {
      if (Math.abs(Math.hypot(values[i], values[i + 1], values[i + 2]) - 1) >= 0.02 ||
          (d.w === 4 && Math.abs(Math.abs(values[i + 3]) - 1) >= 1e-5)) {
        fail('Invalid decoded attribute or animation value.');
      }
    }
  }
  function float(d, type) { return d.a.componentType === 5126 && d.a.type === type && !d.a.normalized; }
  function normalizedUnsigned(d, type) { return [5121, 5123].includes(d.a.componentType) && d.a.normalized === true && d.a.type === type; }
  let triangles = 0;
  const meshTriangles = [];
  for (const mesh of meshes) {
    if (mesh.weights !== undefined) fail('Morph weights unsupported.');
    let count = 0;
    for (const p of mesh.primitives) {
      const pos = get(p.attributes.POSITION);
      checkRange(pos, 10000);
      for (const [name, index] of Object.entries(p.attributes)) {
        const d = get(index);
        if (name === 'POSITION') continue;
        if (name === 'NORMAL') { if (!float(d, 'VEC3')) fail('Invalid normal format.'); checkDirections(d); }
        else if (name === 'TANGENT') { if (!float(d, 'VEC4')) fail('Invalid tangent format.'); checkDirections(d); }
        else if (/^TEXCOORD_[01]$/.test(name)) { if (!float(d, 'VEC2') && !normalizedUnsigned(d, 'VEC2')) fail('Invalid texture coordinate format.'); checkRange(d, 1000); }
        else if (name === 'COLOR_0') { if (!['VEC3', 'VEC4'].includes(d.a.type) || (!float(d, d.a.type) && !normalizedUnsigned(d, d.a.type))) fail('Invalid color format.'); rows(d, r => r.every(fraction)); }
        else if (name === 'JOINTS_0') { if (![5121, 5123].includes(d.a.componentType) || d.a.type !== 'VEC4' || d.a.normalized) fail('Invalid joint format.'); }
        else if (name === 'WEIGHTS_0') { if (!float(d, 'VEC4') && !normalizedUnsigned(d, 'VEC4')) fail('Invalid weight format.'); rows(d, r => r.every(fraction) && Math.abs(r.reduce((a, b) => a + b, 0) - 1) < 0.025); }
        else fail('Unsupported vertex attribute.');
      }
      const hasJ = Object.hasOwn(p.attributes, 'JOINTS_0'), hasW = Object.hasOwn(p.attributes, 'WEIGHTS_0');
      if (hasJ !== hasW) fail('Joint/weight pair required.');
      const idx = p.indices === undefined ? null : get(p.indices);
      if (idx?.a.normalized) fail('Normalized indices unsupported.');
      count += (idx?.a.count ?? pos.a.count) / 3;
    }
    triangles += count;
    meshTriangles.push(count);
  }
  // Bound instancing as well as unique source geometry.
  let sceneTriangles = 0;
  for (const n of nodes) {
    if (n.camera !== undefined || n.weights !== undefined) fail('Unsupported node feature.');
    if (n.matrix !== undefined) {
      if (!vector(n.matrix, 16, 10000) || n.translation !== undefined || n.rotation !== undefined || n.scale !== undefined || n.matrix[3] !== 0 || n.matrix[7] !== 0 || n.matrix[11] !== 0 || n.matrix[15] !== 1) {
        fail('Invalid matrix transform.');
      }
    }
    if ((n.translation !== undefined && !vector(n.translation, 3, 10000)) || (n.scale !== undefined && !vector(n.scale, 3, 1000)) || (n.rotation !== undefined && (!vector(n.rotation, 4, 1) || !unit(n.rotation)))) {
      fail('Invalid node transform.');
    }
    if (n.mesh !== undefined) {
      sceneTriangles += meshTriangles[n.mesh];
      const maxSceneTris = profile === 'universal' ? 500000 : 200000;
      if (sceneTriangles > maxSceneTris) fail('Instanced triangle budget exceeded.');
      for (const p of meshes[n.mesh].primitives) {
        const j = p.attributes.JOINTS_0;
        if ((n.skin === undefined && j !== undefined) || (n.skin !== undefined && j === undefined)) fail('Skin and joint attributes must agree.');
        if (j !== undefined) {
          const count = skins[n.skin].joints.length;
          rows(get(j), r => r.every(x => Number.isInteger(x) && x >= 0 && x < count));
        }
      }
    } else if (n.skin !== undefined) fail('Skin requires mesh.');
  }
  for (const m of doc.materials ?? []) {
    if ((m.alphaMode !== undefined && !['OPAQUE', 'MASK', 'BLEND'].includes(m.alphaMode)) || (m.alphaCutoff !== undefined && !fraction(m.alphaCutoff)) || (m.doubleSided !== undefined && typeof m.doubleSided !== 'boolean')) {
      fail('Invalid material flags.');
    }
    const p = m.pbrMetallicRoughness;
    if (p !== undefined && (!p || typeof p !== 'object' || Array.isArray(p))) fail('Invalid material.');
    if ((p?.baseColorFactor !== undefined && (!vector(p.baseColorFactor, 4, 1) || !p.baseColorFactor.every(fraction))) || (p?.metallicFactor !== undefined && !fraction(p.metallicFactor)) || (p?.roughnessFactor !== undefined && !fraction(p.roughnessFactor)) || (m.emissiveFactor !== undefined && (!vector(m.emissiveFactor, 3, 1) || !m.emissiveFactor.every(fraction)))) {
      fail('Invalid material factors.');
    }
    if (m.normalTexture?.scale !== undefined && !bounded(m.normalTexture.scale, 10)) fail('Invalid normalTexture scale.');
    if (m.occlusionTexture?.strength !== undefined && !fraction(m.occlusionTexture.strength)) fail('Invalid occlusionTexture strength.');
  }
  let duration = 0;
  for (const animation of doc.animations ?? []) {
    const targets = new Set();
    for (const channel of animation.channels) {
      const key = channel.target.node + ':' + channel.target.path;
      if (targets.has(key)) fail('Duplicate animation target.');
      targets.add(key);
      if (nodes[channel.target.node].matrix !== undefined) fail('Animated matrix node unsupported.');
      const sampler = animation.samplers[channel.sampler], input = get(sampler.input), output = get(sampler.output);
      let last = -1;
      for (const t of input.data) {
        if (t < 0 || t <= last || t > 600) fail('Invalid animation time sequence.');
        last = t;
      }
      duration = Math.max(duration, last);
      rows(output, r => channel.target.path === 'rotation' ? unit(r) : r.every(x => bounded(x, channel.target.path === 'scale' ? 1000 : 10000)));
    }
  }
  return Object.freeze({ ...summary, triangles, sceneTriangles, durationSeconds: duration, decodedScalars: summary.elements });
}

async function decodeRasterImageDimensions(slice, mimeType, decodeImageFn) {
  if (typeof decodeImageFn === 'function') {
    return await decodeImageFn(slice, mimeType);
  }
  if (mimeType === 'image/png' && typeof createImageBitmap === 'function') {
    return await decodeStaticPng(slice);
  }
  if (typeof createImageBitmap === 'function' && typeof Blob === 'function') {
    let bitmap = null;
    try {
      const blob = new Blob([slice], { type: mimeType });
      bitmap = await createImageBitmap(blob);
      return { width: bitmap.width, height: bitmap.height };
    } finally {
      try { bitmap?.close?.(); } catch {}
    }
  }
  return null;
}

/**
 * Final acceptance: the exact bounded snapshot is structurally inspected and
 * every embedded image must decode. Only the default decoder may reuse cached
 * results, keyed by an independently verified digest and validation profile.
 */
export async function decodeSessionGlbAsync(bytes, options = {}) {
  const profile = options.profile ?? 'legacy';
  const raw = snapshotGlb(bytes, profile);
  const decodeImageFn = options.decodeImage;
  const customDecoder = typeof decodeImageFn === 'function';
  const hasDecoder = customDecoder ||
    (typeof createImageBitmap === 'function' && typeof Blob === 'function');
  const suppliedDigest = typeof options.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(options.sha256)
    ? options.sha256.toLowerCase()
    : null;
  let cacheKey = null;
  if (suppliedDigest && !customDecoder && globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', raw);
    const actualDigest = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    if (actualDigest !== suppliedDigest) fail('Asset digest does not match candidate bytes.');
    cacheKey = `${GLB_VALIDATOR_VERSION}:${profile}:raster-required:${hasDecoder ? 'bitmap' : 'none'}:${actualDigest}`;
    if (validationCache.has(cacheKey)) return validationCache.get(cacheKey);
  }

  const summary = inspectOwnedGlb(raw, profile);
  const descriptors = summary.imageDescriptors ?? [];
  if (descriptors.length && !hasDecoder) fail('Embedded texture decoder is unavailable in this environment.');
  // Process one image at a time per model; the existing batch validator runs
  // at most two models concurrently. No decoded image is retained.
  for (const desc of descriptors) {
    const slice = raw.slice(desc.byteOffset, desc.byteOffset + desc.byteLength);
    let decoded;
    try {
      decoded = await decodeRasterImageDimensions(slice, desc.mimeType, decodeImageFn);
    } catch {
      fail('Embedded texture image failed raster decode verification.');
    }
    if (!decoded || decoded.width !== desc.width || decoded.height !== desc.height) {
      fail('Embedded texture decoded dimensions do not match container header.');
    }
  }
  return rememberValidation(cacheKey, summary);
}

export async function decodeSessionGlbImagesAsync(bytes, options = {}) {
  return decodeSessionGlbAsync(bytes, options);
}
