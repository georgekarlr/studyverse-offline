// The linker and the guest must agree on when to include GLB support.
export function isGlbAsset(entry:{path:string;mimeType:string;mediaType?:string}) {
  return /\.glb$/i.test(entry.path) && (entry.mimeType || entry.mediaType)==='model/gltf-binary';
}

interface ModelImage {
  readonly source: number;
  readonly srgb: boolean;
  /** Distinct native textures on this source. Aliases and unused images have zero. */
  readonly samplers: number;
  readonly mipmaps: boolean;
  readonly exif?: boolean;
  readonly width: number;
  readonly height: number;
}

/** Only derived, bounded sizing data travels with a runtime asset descriptor. */
export interface AssetLayout {
  readonly width?: number;
  readonly height?: number;
  /** Authored mip counts for compressed texture planning. */
  readonly ktx2?: {readonly mipCount: number};
  readonly dds?: {readonly fourCC: number; readonly mipCount: number};
  readonly modelGpu?: {
    readonly geometryBytes: number;
    readonly uint8Indices: number;
    /** Stored dimensions are also used for budgeting orientation-tagged images. */
    readonly images: readonly ModelImage[];
  };
}

// Only canonical sources carry GPU allocations. Validate the complete table
// before treating a model as eligible for speculative loading.
function imageLayout(input: readonly ModelImage[]) {
  if (!Array.isArray(input) || input.length > 8) return;
  const result: ModelImage[] = [];
  let count = 0;
  for (const entry of input) {
    if (!entry) return;
    const { source, srgb, width, height, samplers, mipmaps, exif } = entry;
    if (!Number.isInteger(source) || source < 0 || source > result.length || typeof srgb !== 'boolean' ||
        !Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
        width > 2048 || height > 2048 || typeof mipmaps !== 'boolean' ||
        !Number.isInteger(samplers) || samplers < 0 || (!samplers && mipmaps) ||
        (exif !== undefined && typeof exif !== 'boolean')) return;
    count += samplers;
    if (count > 16) return;
    const prior = result[source];
    if (prior && (samplers || !prior.samplers || prior.source !== source || prior.srgb !== srgb ||
        prior.width !== width || prior.height !== height || prior.exif !== exif)) return;
    result.push(Object.freeze({ source, srgb, width, height, samplers, mipmaps, ...(exif ? {exif} : {}) }));
  }
  return Object.freeze(result);
}

export function assetLayout(asset: AssetLayout): AssetLayout {
  const {width, height, dds, modelGpu} = asset;
  if (modelGpu) {
    const {geometryBytes, uint8Indices} = modelGpu;
    if (Number.isSafeInteger(geometryBytes) && geometryBytes > 0 &&
        Number.isSafeInteger(uint8Indices) && uint8Indices >= 0 && uint8Indices <= geometryBytes) {
      const images = imageLayout(modelGpu.images);
      if (images) return {modelGpu: Object.freeze({geometryBytes, uint8Indices, images})};
    }
  }
  const count=asset.ktx2?.mipCount;
  if (count && width && height && Number.isInteger(count) && count>0 &&
      count<=1+Math.floor(Math.log2(Math.max(width,height))) &&
      Number.isInteger(width) && Number.isInteger(height) && width>0 && height>0 && width<=8192 && height<=8192)
    return {width,height,ktx2:Object.freeze({mipCount:count})};
  if (dds && width && height && Number.isInteger(width) && Number.isInteger(height) &&
      width > 0 && height > 0 && width <= 8192 && height <= 8192 &&
      Number.isInteger(dds.mipCount) && dds.mipCount > 0 &&
      dds.mipCount <= 1 + Math.floor(Math.log2(Math.max(width, height))) &&
      [0x31545844, 0x33545844, 0x35545844].includes(dds.fourCC)) {
    return {width, height, dds: Object.freeze({fourCC: dds.fourCC, mipCount: dds.mipCount})};
  }
  return {
    ...(width === undefined ? {} : {width}),
    ...(height === undefined ? {} : {height}),
  };
}
