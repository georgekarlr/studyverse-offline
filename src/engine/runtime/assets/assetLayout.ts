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
  };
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
      return {modelGpu: Object.freeze({geometryBytes, uint8Indices, textureSizes: Object.freeze([...textureSizes])})};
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
