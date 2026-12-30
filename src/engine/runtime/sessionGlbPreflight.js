import { glbImageSources } from './assets/glbImageSources.js';
import { jpegDimensions } from './assets/jpegDimensions.js';
// Staged Session & Universal GLB candidate validation, NOT a runtime loader.
// Self-contained, uncompressed GLB 2.0 models with optional bounded embedded
// image/png or image/jpeg textures via bufferViews (no external URIs or extensions).
import { inspectStaticPng } from './staticPngDecode.js';

export const GLB_VALIDATOR_VERSION = 6;
const DEFAULT_LIMITS = Object.freeze({
  maxBytes: 1024 * 1024,
  maxJsonBytes: 256 * 1024,
  maxNodes: 256,
  maxMeshes: 128,
  maxAccessors: 512,
  maxViews: 512,
  maxElements: 500000,
  maxAnimations: 32,
  maxChannels: 256,
  maxSkins: 16,
  maxDepth: 64,
  maxJsonEntries: 20000,
  maxImages: 8,
  maxImageBytes: 512 * 1024,
  maxImageDimension: 1024,
  maxDecodedImageBytes: 16 * 1024 * 1024,
});
// Larger assets can use quota-backed storage, but model decoding still needs its own working-set limits.
export const UNIVERSAL_SESSION_GLB_LIMITS = Object.freeze({
  ...DEFAULT_LIMITS,
  maxBytes: 128 * 1024 * 1024,
  maxJsonBytes: 1024 * 1024,
  maxElements: 8000000,
  maxNodes: 512,
  maxMeshes: 256,
  maxAccessors: 1024,
  maxViews: 1024,
  maxChannels: 512,
  maxJsonEntries: 60000,
  maxImages: 8,
  maxImageBytes: 4 * 1024 * 1024,
  maxImageDimension: 2048,
  maxDecodedImageBytes: 32 * 1024 * 1024,
});
const fail = message => { throw new Error('Session GLB: ' + message); };
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const uint = v => Number.isSafeInteger(v) && v >= 0;
const positive = v => uint(v) && v > 0;
const ref = (v, n, label) => { if (!uint(v) || v >= n) fail('Invalid ' + label + ' reference.'); };
const arr = (doc, key, max) => {
  const a = doc[key] === undefined ? [] : doc[key];
  if (!Array.isArray(a) || a.length > max || a.some(v => !record(v))) fail('Invalid or oversized ' + key + '.');
  return a;
};
const offset = (v, label) => { if (v === undefined) return 0; if (!uint(v)) fail('Invalid ' + label + ' offset.'); return v; };
const TYPES = Object.freeze({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 });
const COMPONENTS = Object.freeze({ 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 });
const SAMPLER_MAG_FILTERS = new Set([9728, 9729]);
const SAMPLER_MIN_FILTERS = new Set([9728, 9729, 9984, 9985, 9986, 9987]);
const SAMPLER_WRAPS = new Set([33071, 33648, 10497]);

function inspectEmbeddedImageSlice(slice, mimeType, maxDimension) {
  let width = 0;
  let height = 0, exif = false;
  if (mimeType === 'image/png') {
    let dims;
    try {
      dims = inspectStaticPng(slice);
    } catch {
      fail('Embedded PNG image failed container header inspection.');
    }
    width = dims.width;
    height = dims.height;
  } else if (mimeType === 'image/jpeg') {
    const dims = jpegDimensions(slice);
    if (!dims) fail('Embedded JPEG image is missing valid frame dimensions.');
    width = dims.width;
    height = dims.height;
    exif = dims.exif;
  } else {
    fail('Embedded image MIME type must be image/png or image/jpeg.');
  }
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0 || width > maxDimension || height > maxDimension) {
    fail(`Embedded image dimensions exceed ${maxDimension} px limit.`);
  }
  return { width, height, exif };
}

/** Structural preflight only. Limits are staged candidate caps, not production quotas. */
export function inspectSessionGlb(bytes, overrides = {}, profile = 'legacy') {
  const ceiling = profile === 'universal' ? UNIVERSAL_SESSION_GLB_LIMITS : DEFAULT_LIMITS;
  const limits = { ...ceiling, ...overrides };
  if (Object.keys(limits).some(k => !Object.hasOwn(ceiling, k) || !positive(limits[k]) || limits[k] > ceiling[k])) {
    fail('Invalid candidate limits.');
  }
  if (!(bytes instanceof Uint8Array) || bytes.length < 24 || bytes.length > limits.maxBytes) {
    fail('Invalid byte budget.');
  }
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (v.getUint32(0, true) !== 0x46546c67 || v.getUint32(4, true) !== 2 || v.getUint32(8, true) !== bytes.length) {
    fail('Invalid container header.');
  }
  const jsonLength = v.getUint32(12, true);
  if (!positive(jsonLength) || jsonLength % 4 || jsonLength > limits.maxJsonBytes || jsonLength > bytes.length - 20 || v.getUint32(16, true) !== 0x4e4f534a) {
    fail('Invalid JSON chunk.');
  }
  let doc;
  try {
    doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(20, 20 + jsonLength)));
  } catch {
    fail('Invalid UTF-8 JSON.');
  }
  if (!record(doc) || !record(doc.asset) || doc.asset.version !== '2.0' || (doc.asset.minVersion !== undefined && doc.asset.minVersion !== '2.0')) {
    fail('Unsupported asset version.');
  }
  // Walk all JSON values, including extras; do not allow nested URI or extension payloads.
  const stack = [[doc, 0]];
  let entries = 0;
  while (stack.length) {
    const [value, depth] = stack.pop();
    if (++entries > limits.maxJsonEntries || depth > limits.maxDepth) fail('JSON complexity budget exceeded.');
    if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        if (['uri', 'extensions', 'extensionsUsed', 'extensionsRequired', '__proto__', 'constructor', 'prototype'].includes(key)) {
          fail('External references or extensions are not supported.');
        }
        stack.push([child, depth + 1]);
      }
    }
  }
  // Exactly one JSON chunk and, for this subset, exactly one embedded BIN chunk.
  const binStart = 20 + jsonLength;
  if (binStart + 8 > bytes.length || v.getUint32(binStart + 4, true) !== 0x004e4942) fail('Missing embedded binary chunk.');
  const binLength = v.getUint32(binStart, true);
  if (!positive(binLength) || binLength % 4 || binLength !== bytes.length - binStart - 8) fail('Invalid binary chunk bounds.');
  const buffers = arr(doc, 'buffers', 1);
  if (buffers.length !== 1 || !positive(buffers[0].byteLength) || buffers[0].byteLength > binLength || binLength - buffers[0].byteLength > 3) {
    fail('Invalid embedded buffer.');
  }
  const bufferLength = buffers[0].byteLength;
  if (bytes.subarray(binStart + 8 + bufferLength).some(n => n !== 0)) fail('Invalid binary padding.');

  const views = arr(doc, 'bufferViews', limits.maxViews);
  const accessors = arr(doc, 'accessors', limits.maxAccessors);
  const nodes = arr(doc, 'nodes', limits.maxNodes);
  const meshes = arr(doc, 'meshes', limits.maxMeshes);
  const skins = arr(doc, 'skins', limits.maxSkins);
  const animations = arr(doc, 'animations', limits.maxAnimations);
  const materials = arr(doc, 'materials', limits.maxMeshes);
  const scenes = arr(doc, 'scenes', limits.maxNodes);
  const images = arr(doc, 'images', limits.maxImages);
  const samplers = arr(doc, 'samplers', limits.maxImages * 2);
  const textures = arr(doc, 'textures', limits.maxImages * 2);

  for (const view of views) {
    const start = offset(view.byteOffset, 'buffer view');
    if (view.buffer !== 0 || !positive(view.byteLength) || start > bufferLength || view.byteLength > bufferLength - start) {
      fail('Buffer view exceeds embedded data.');
    }
    if (view.byteStride !== undefined && (!uint(view.byteStride) || view.byteStride < 4 || view.byteStride > 252 || view.byteStride % 4)) {
      fail('Invalid buffer view stride.');
    }
  }

  const imageBufferViewSet = new Set();
  const imageDescriptors = [];
  const imageLayout = [];
  let remainingDecodedBytes = limits.maxDecodedImageBytes;
  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    if (img.mimeType !== 'image/png' && img.mimeType !== 'image/jpeg') {
      fail('Embedded image MIME type must be image/png or image/jpeg.');
    }
    ref(img.bufferView, views.length, 'image buffer view');
    const view = views[img.bufferView];
    if (view.byteStride !== undefined || view.target !== undefined) {
      fail('Embedded image buffer view cannot define byteStride or geometry target.');
    }
    if (view.byteLength <= 0 || view.byteLength > limits.maxImageBytes) {
      fail(`Embedded image exceeds ${Math.round(limits.maxImageBytes / (1024 * 1024))} MiB encoded budget.`);
    }
    imageBufferViewSet.add(img.bufferView);
    const start = binStart + 8 + (view.byteOffset ?? 0);
    const slice = bytes.subarray(start, start + view.byteLength);
    const { width, height, exif } = inspectEmbeddedImageSlice(slice, img.mimeType, limits.maxImageDimension);
    const maxWForRem = Math.floor(remainingDecodedBytes / (4 * height));
    if (width > maxWForRem) {
      fail('Embedded image aggregate decoded memory exceeds 32 MiB budget.');
    }
    const decodedBytes = 4 * width * height;
    remainingDecodedBytes -= decodedBytes;
    // Keep validated storage dimensions for budgeting. With EXIF, the
    // browser must resolve orientation before selecting a resize rectangle.
    imageLayout.push({ width: exif ? 0 : width, height: exif ? 0 : height, source: i, srgb: false });
    imageDescriptors.push({
      index: i,
      mimeType: img.mimeType,
      bufferView: img.bufferView,
      byteOffset: start,
      byteLength: view.byteLength,
      width,
      height,
      decodedBytes,
    });
  }

  for (const sampler of samplers) {
    if (sampler.magFilter !== undefined && !SAMPLER_MAG_FILTERS.has(sampler.magFilter)) fail('Unsupported sampler magFilter.');
    if (sampler.minFilter !== undefined && !SAMPLER_MIN_FILTERS.has(sampler.minFilter)) fail('Unsupported sampler minFilter.');
    if (sampler.wrapS !== undefined && !SAMPLER_WRAPS.has(sampler.wrapS)) fail('Unsupported sampler wrapS.');
    if (sampler.wrapT !== undefined && !SAMPLER_WRAPS.has(sampler.wrapT)) fail('Unsupported sampler wrapT.');
  }

  for (const texture of textures) {
    ref(texture.source, images.length, 'texture image');
    if (texture.sampler !== undefined) ref(texture.sampler, samplers.length, 'texture sampler');
  }

  const requiredTexCoordsByMaterial = new Map();
  const checkTexInfo = (texInfo, matIdx, label) => {
    if (texInfo === undefined) return;
    if (!record(texInfo)) fail(`Invalid material ${label}.`);
    ref(texInfo.index, textures.length, `material ${label} texture`);
    const texCoord = texInfo.texCoord === undefined ? 0 : texInfo.texCoord;
    if (texCoord !== 0 && texCoord !== 1) fail(`Unsupported ${label} texCoord index.`);
    let set = requiredTexCoordsByMaterial.get(matIdx);
    if (!set) {
      set = new Set();
      requiredTexCoordsByMaterial.set(matIdx, set);
    }
    set.add(`TEXCOORD_${texCoord}`);
    return texCoord;
  };
  for (let mIdx = 0; mIdx < materials.length; mIdx++) {
    const m = materials[mIdx];
    const p = m.pbrMetallicRoughness;
    if (p !== undefined && !record(p)) fail('Invalid material.');
    checkTexInfo(p?.baseColorTexture, mIdx, 'baseColorTexture');
    checkTexInfo(p?.metallicRoughnessTexture, mIdx, 'metallicRoughnessTexture');
    checkTexInfo(m.normalTexture, mIdx, 'normalTexture');
    checkTexInfo(m.occlusionTexture, mIdx, 'occlusionTexture');
    checkTexInfo(m.emissiveTexture, mIdx, 'emissiveTexture');
  }

  let elements = 0;
  for (const a of accessors) {
    if (a.sparse !== undefined || !Object.hasOwn(COMPONENTS, a.componentType) || !Object.hasOwn(TYPES, a.type) || !positive(a.count)) {
      fail('Unsupported accessor.');
    }
    ref(a.bufferView, views.length, 'accessor buffer view');
    if (imageBufferViewSet.has(a.bufferView)) fail('Image buffer view cannot be shared with geometry accessors.');
    const view = views[a.bufferView], component = COMPONENTS[a.componentType], components = TYPES[a.type], start = offset(a.byteOffset, 'accessor');
    // glTF matrix columns require four-byte alignment. Restrict candidate matrices to FLOAT.
    if (a.type.startsWith('MAT') && a.componentType !== 5126) fail('Unsupported packed matrix accessor.');
    const size = component * components, stride = view.byteStride ?? size;
    if (start % component || ((view.byteOffset ?? 0) + start) % component || stride < size || stride % component || start > view.byteLength || size > view.byteLength - start || a.count > 1 + Math.floor((view.byteLength - start - size) / stride)) {
      fail('Accessor exceeds its buffer view.');
    }
    if (a.count > Math.floor((limits.maxElements - elements) / components)) fail('Accessor element budget exceeded.');
    elements += a.count * components;
  }

  // PlayCanvas shares a vertex buffer for matching attribute/accessor sets,
  // generates missing normals and allocates an index buffer per primitive.
  const vertexSets = new Set();
  let geometryBytes = 0, uint8Indices = 0;
  let primitives = 0;
  for (const mesh of meshes) {
    if (!Array.isArray(mesh.primitives) || !mesh.primitives.length || mesh.primitives.length > limits.maxMeshes - primitives) {
      fail('Primitive budget exceeded.');
    }
    primitives += mesh.primitives.length;
    for (const p of mesh.primitives) {
      if (!record(p) || !record(p.attributes) || !Object.hasOwn(p.attributes, 'POSITION') || p.targets !== undefined || (p.mode !== undefined && p.mode !== 4)) {
        fail('Only triangle primitives without morph targets are candidates.');
      }
      for (const i of Object.values(p.attributes)) ref(i, accessors.length, 'attribute');
      const position = accessors[p.attributes.POSITION];
      if (position.type !== 'VEC3' || position.componentType !== 5126) fail('Invalid position accessor.');
      if (Object.values(p.attributes).some(i => accessors[i].count !== position.count)) fail('Mismatched attribute counts.');
      const attributes = Object.keys(p.attributes).sort();
      const key = attributes.map(name => name + ':' + p.attributes[name]).join();
      if (!vertexSets.has(key)) {
        vertexSets.add(key);
        let stride = Object.hasOwn(p.attributes, 'NORMAL') ? 0 : 12;
        for (const name of attributes) {
          const a = accessors[p.attributes[name]];
          stride += Math.ceil(TYPES[a.type] * COMPONENTS[a.componentType] / 4) * 4;
        }
        geometryBytes += stride * position.count;
      }
      if (p.indices !== undefined) {
        ref(p.indices, accessors.length, 'indices');
        const a = accessors[p.indices];
        if (a.type !== 'SCALAR' || ![5121, 5123, 5125].includes(a.componentType) || a.count % 3) fail('Invalid index accessor.');
        const view = views[a.bufferView];
        if (view.byteStride !== undefined) fail('Strided indices are unsupported.');
        const start = binStart + 8 + (view.byteOffset ?? 0) + (a.byteOffset ?? 0), width = COMPONENTS[a.componentType];
        geometryBytes += a.count * width;
        if (width === 1) uint8Indices += a.count; // WebGPU widens these to uint16.
        for (let i = 0; i < a.count; i++) {
          const at = start + i * width;
          const index = width === 1 ? v.getUint8(at) : width === 2 ? v.getUint16(at, true) : v.getUint32(at, true);
          if (index >= position.count) fail('Index exceeds position count.');
        }
      } else if (position.count % 3) fail('Invalid nonindexed triangle count.');
      if (p.material !== undefined) {
        ref(p.material, materials.length, 'material');
        const requiredUvs = requiredTexCoordsByMaterial.get(p.material);
        if (requiredUvs) {
          for (const uvAttr of requiredUvs) {
            if (!Object.hasOwn(p.attributes, uvAttr)) {
              fail(`Textured material requires ${uvAttr} attribute on primitive.`);
            }
          }
        }
      }
    }
  }
  if (!meshes.length) fail('No candidate mesh.');
  const parents = new Uint16Array(nodes.length);
  const children = nodes.map((node, i) => {
    if (node.mesh !== undefined) ref(node.mesh, meshes.length, 'node mesh');
    if (node.skin !== undefined) ref(node.skin, skins.length, 'node skin');
    const a = node.children ?? [];
    if (!Array.isArray(a) || a.length > nodes.length || new Set(a).size !== a.length) fail('Invalid node children.');
    for (const child of a) {
      ref(child, nodes.length, 'child node');
      if (child === i || ++parents[child] > 1) fail('Invalid node hierarchy.');
    }
    return a;
  });
  const queue = [];
  for (let i = 0; i < nodes.length; i++) if (!parents[i]) queue.push([i, 0]);
  let visited = 0;
  for (let i = 0; i < queue.length; i++) {
    const [n, depth] = queue[i];
    if (depth > limits.maxDepth) fail('Node hierarchy too deep.');
    visited++;
    for (const child of children[n]) queue.push([child, depth + 1]);
  }
  if (visited !== nodes.length) fail('Cyclic node hierarchy.');
  for (const scene of scenes) {
    const roots = scene.nodes ?? [];
    if (!Array.isArray(roots) || roots.length > nodes.length || new Set(roots).size !== roots.length) fail('Invalid scene roots.');
    for (const n of roots) {
      ref(n, nodes.length, 'scene node');
      if (parents[n]) fail('Scene root has a parent.');
    }
  }
  if (doc.scene !== undefined) ref(doc.scene, scenes.length, 'default scene');
  for (const skin of skins) {
    if (!Array.isArray(skin.joints) || !skin.joints.length || skin.joints.length > nodes.length || new Set(skin.joints).size !== skin.joints.length) {
      fail('Invalid skin joints.');
    }
    for (const j of skin.joints) ref(j, nodes.length, 'skin joint');
    if (skin.skeleton !== undefined) ref(skin.skeleton, nodes.length, 'skin skeleton');
    if (skin.inverseBindMatrices !== undefined) {
      ref(skin.inverseBindMatrices, accessors.length, 'bind matrices');
      const a = accessors[skin.inverseBindMatrices];
      if (a.type !== 'MAT4' || a.componentType !== 5126 || a.count !== skin.joints.length) fail('Invalid inverse bind matrices.');
    }
  }
  let channels = 0;
  for (const animation of animations) {
    const a = animation.samplers, c = animation.channels;
    if (!Array.isArray(a) || !Array.isArray(c) || !a.length || !c.length || a.length > limits.maxChannels || c.length > limits.maxChannels - channels) {
      fail('Animation budget exceeded.');
    }
    channels += c.length;
    for (const sampler of a) {
      if (!record(sampler)) fail('Invalid animation sampler.');
      ref(sampler.input, accessors.length, 'animation input');
      ref(sampler.output, accessors.length, 'animation output');
      const input = accessors[sampler.input];
      if (input.type !== 'SCALAR' || input.componentType !== 5126 || !['LINEAR', 'STEP'].includes(sampler.interpolation ?? 'LINEAR')) {
        fail('Unsupported animation sampler.');
      }
    }
    for (const channel of c) {
      if (!record(channel) || !record(channel.target) || !['translation', 'rotation', 'scale'].includes(channel.target.path)) {
        fail('Unsupported animation channel.');
      }
      ref(channel.sampler, a.length, 'animation sampler');
      ref(channel.target.node, nodes.length, 'animation node');
      const sampler = a[channel.sampler], input = accessors[sampler.input], output = accessors[sampler.output];
      if (output.componentType !== 5126 || output.count !== input.count || output.type !== (channel.target.path === 'rotation' ? 'VEC4' : 'VEC3')) {
        fail('Invalid animation output.');
      }
    }
  }
  // Each sampler state on a canonical source requires a separate texture.
  // Store dimensions, leaving the actual mip cost to the selected device.
  const sources = glbImageSources(doc, bytes.subarray(binStart + 8));
  for (const desc of imageDescriptors) {
    const { source, srgb } = sources[desc.index];
    const image = imageLayout[desc.index];
    image.source = source;
    image.srgb = srgb;
    Object.freeze(image);
    if (source !== desc.index) desc.duplicateOf = source;
    Object.freeze(desc);
  }
  const unique = new Set(), textureSizes = [];
  for (const texture of textures) {
    const index = sources[texture.source].source;
    const sampler = samplers[texture.sampler];
    const key = [index, sampler?.minFilter ?? 9987, sampler?.magFilter ?? 9729,
      sampler?.wrapS ?? 10497, sampler?.wrapT ?? 10497].join();
    if (unique.has(key)) continue;
    unique.add(key);
    const { width, height } = imageDescriptors[index];
    textureSizes.push(width, height);
  }
  const modelGpu = Object.freeze({ geometryBytes, uint8Indices,
    textureSizes: Object.freeze(textureSizes), images: Object.freeze(imageLayout) });
  // Deliberately return only an immutable summary, not a runtime-ready model.
  return Object.freeze({
    byteLength: bytes.length,
    jsonBytes: jsonLength,
    bufferBytes: bufferLength,
    meshes: meshes.length,
    nodes: nodes.length,
    primitives,
    accessors: accessors.length,
    elements,
    skins: skins.length,
    animations: animations.length,
    channels,
    images: images.length,
    textures: textures.length,
    samplers: samplers.length,
    decodedImageBytes: limits.maxDecodedImageBytes - remainingDecodedBytes,
    imageDescriptors: Object.freeze(imageDescriptors),
    modelGpu,
  });
}
/** The production Session path must reject supplied assets until all lifecycle gates are ready. */
export function assertNoUnsupportedSessionAssets(assets) {
  if (assets?.length) throw new Error('Session Game binary assets are not enabled yet. Existing assets and source were not changed.');
}
