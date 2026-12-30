import { UNIVERSAL_SESSION_GLB_LIMITS as limits } from '../sessionGlbPreflight.js';

export const DRACO_EXTENSION = 'KHR_draco_mesh_compression';

// Scan only the bounded metadata chunk. Ordinary models go straight to
// the existing validation pipeline, without loading a codec or copying BIN.
export function usesDraco(bytes: Uint8Array): boolean {
  if (bytes.length<28 || bytes.length>limits.maxBytes) return false;
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  const size=v.getUint32(12,true);
  return v.getUint32(0,true)===0x46546c67 && v.getUint32(4,true)===2 &&
    v.getUint32(8,true)===bytes.length && v.getUint32(16,true)===0x4e4f534a &&
    size>0 && size%4===0 && size<=limits.maxJsonBytes && size<=bytes.length-28 &&
    new TextDecoder().decode(bytes.subarray(20,20+size)).includes(DRACO_EXTENSION);
}
