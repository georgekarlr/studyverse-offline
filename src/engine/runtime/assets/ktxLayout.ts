interface TextureCaps {
  deviceType?: string;
  extCompressedTextureASTC?: unknown;
  extCompressedTextureS3TC?: unknown;
  extCompressedTextureS3TC_SRGB?: unknown;
  extCompressedTextureETC?: unknown;
}
export type Target='astc'|'bc3'|'etc2'|'rgba';

// Shared by world planning, the registry and the actual transcode. Only this
// compact calculation is serialized into the guest, never the WASM decoder.
export function ktxLayout(device:TextureCaps, meta:{width?:number;height?:number;ktx2?:{mipCount:number}},
  cap:number, srgb=true, mipmaps=true) {
  const w=meta?.width, h=meta?.height;
  if (!w || !h || !Number.isInteger(w) || !Number.isInteger(h) || !(cap>=1) || w<1 || h<1 || w>8192 || h>8192) return;
  let first=0;
  const edge=Math.max(w,h);
  while ((edge>>first)>cap) first++;
  const count=meta.ktx2?.mipCount ?? 1+Math.floor(Math.log2(edge));
  if (!Number.isInteger(count) || count>14 || first>=count) return;
  const width=Math.max(1,w>>first), height=Math.max(1,h>>first);
  let target:Target='rgba';
  if (!(width%4 || height%4)) {
    if (device?.extCompressedTextureASTC) target='astc';
    else if (device?.extCompressedTextureS3TC && (!srgb || device.deviceType==='webgpu' || device.extCompressedTextureS3TC_SRGB))
      target='bc3';
    else if (device?.extCompressedTextureETC) target='etc2';
  }
  const stop=mipmaps ? count : first+1;
  let gpuBytes=0;
  for (let i=first;i<stop;i++) {
    const x=Math.max(1,w>>i), y=Math.max(1,h>>i);
    gpuBytes+=target==='rgba' ? x*y*4 : Math.ceil(x/4)*Math.ceil(y/4)*16;
  }
  return {first,stop,width,height,edge:edge>>first,target,gpuBytes};
}
