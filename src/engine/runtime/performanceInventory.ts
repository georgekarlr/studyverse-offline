import {estimateImageDecodedBytes, safeAddBytes} from './universal/resourceBudget';

export interface AssetHeader {
  readonly path?: string;
  readonly mimeType?: string;
  readonly mediaType?: string;
  readonly byteLength?: number;
  readonly width?: number;
  readonly height?: number;
}

function size(value?: number) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value>0 ? value : 0;
}

export function assetKind(entry: AssetHeader) {
  const mime=String(entry.mimeType ?? entry.mediaType ?? '').toLowerCase();
  const path=String(entry.path ?? '').toLowerCase();
  if (mime.startsWith('model/') || /\.(glb|gltf|obj|stl)$/.test(path)) return 'Model';
  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|avif|ktx2|dds)$/.test(path)) return 'Image';
  if (mime.startsWith('audio/')) return 'Audio';
  if (mime.startsWith('video/')) return 'Video';
  if (mime==='application/wasm' || path.endsWith('.wasm')) return 'WASM';
  return 'Other';
}

interface AssetSize {
  kind: ReturnType<typeof assetKind>;
  position: number;
  bytes: number;
  width: number;
  height: number;
}

export interface PerformanceInventory {
  count: number;
  totalBytes: number;
  largest: readonly AssetSize[];
  imageEstimate: number;
  largestImageEstimate: number;
  measuredImages: number;
  maxDimension: number;
}

// Use only host manifest metadata. Never read asset bodies or retain paths,
// hashes, source text or free-form labels in a diagnostics snapshot.
export function profileAssets(entries?: readonly AssetHeader[] | null): PerformanceInventory | undefined {
  if (!entries) return undefined;
  let totalBytes=0, imageEstimate=0, measuredImages=0, largestImageEstimate=0, maxDimension=0;
  const largest: AssetSize[]=[];
  for (const [index,entry] of entries.entries()) {
    const kind=assetKind(entry);
    const bytes=size(entry.byteLength);
    const width=size(entry.width);
    const height=size(entry.height);
    totalBytes=safeAddBytes(totalBytes,bytes);
    if (kind==='Image' && width && height) {
      const estimate=estimateImageDecodedBytes(width,height);
      imageEstimate=safeAddBytes(imageEstimate,estimate);
      largestImageEstimate=Math.max(largestImageEstimate,estimate);
      maxDimension=Math.max(maxDimension,width,height);
      measuredImages++;
    }
    if (!bytes || (largest.length===5 && bytes<=largest[4].bytes)) continue;
    const at=largest.findIndex(item=>item.bytes<bytes);
    largest.splice(at<0?largest.length:at,0,{kind,position:index+1,bytes,width,height});
    if (largest.length>5) largest.pop();
  }
  return {count:entries.length,totalBytes,largest,imageEstimate,largestImageEstimate,measuredImages,maxDimension};
}
