interface ModelImage {
  readonly source: number;
  readonly srgb: boolean;
  readonly width: number;
  readonly height: number;
}

/** Only derived, bounded sizing data travels with a runtime asset descriptor. */
export interface AssetLayout {
  readonly width?: number;
  readonly height?: number;
  /** Preflight facts for flat block-compressed DDS surfaces. */
  readonly dds?: {readonly fourCC: number; readonly mipCount: number};
  readonly modelGpu?: {
    readonly geometryBytes: number;
    readonly uint8Indices: number;
    /** Width/height pairs, one per native image and sampler combination. */
    readonly textureSizes: readonly number[];
    /** One record per glTF image. A zero pair defers orientation to the decoder. */
    readonly images?: readonly ModelImage[];
  };
}

// Copy only bounded, canonical image references across the storage boundary.
// A missing table is never evidence that a model has no embedded images.
function imageLayout(input: readonly ModelImage[] | undefined, textureCount: number) {
  if (!Array.isArray(input) || input.length > 8 || (!input.length && textureCount)) return;
  const result: ModelImage[] = [];
  for (const entry of input) {
    if (!entry) return;
    const { source, srgb, width, height } = entry;
    if (!Number.isInteger(source) || source < 0 || source > result.length || typeof srgb !== 'boolean' ||
        !Number.isInteger(width) || !Number.isInteger(height) || width < 0 || height < 0 ||
        width > 2048 || height > 2048 || (width === 0) !== (height === 0)) return;
    const prior = result[source];
    if (prior && (prior.source !== source || prior.srgb !== srgb || prior.width !== width || prior.height !== height)) return;
    result.push(Object.freeze({ source, srgb, width, height }));
  }
  return Object.freeze(result);
}

export function assetLayout(asset: AssetLayout): AssetLayout {
  const {width, height, dds, modelGpu} = asset;
  if (modelGpu) {
    const {geometryBytes, uint8Indices, textureSizes} = modelGpu;
    // Discard malformed estimates at a storage boundary. Missing estimates
    // suppress speculative GLB reads but never block a requested transition.
    if (Number.isSafeInteger(geometryBytes) && geometryBytes > 0 &&
        Number.isSafeInteger(uint8Indices) && uint8Indices >= 0 && uint8Indices <= geometryBytes &&
        Array.isArray(textureSizes) && textureSizes.length <= 32 && textureSizes.length % 2 === 0 &&
        textureSizes.every(n => Number.isInteger(n) && n > 0 && n <= 8192)) {
      const images = imageLayout(modelGpu.images, textureSizes.length);
      return {modelGpu: Object.freeze({geometryBytes, uint8Indices,
        textureSizes: Object.freeze([...textureSizes]), ...(images ? {images} : {})})};
    }
  }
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
