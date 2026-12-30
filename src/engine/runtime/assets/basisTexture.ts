// This module is built as a separate, self-contained sandbox dependency.
// Only the named loadKtx2 import includes the transcoder in a game.
import type * as Native from 'playcanvas';
import { BasisUniversal, TranscoderTextureFormat as Format } from '@h00w/basis-universal-transcoder';

declare const __BASIS_WASM__: string;

let decoder: Promise<BasisUniversal> | undefined;
function openDecoder() {
  return decoder ??= BasisUniversal.getInstance(async imports => {
    const bytes=Uint8Array.from(atob(__BASIS_WASM__), c=>c.charCodeAt(0));
    return WebAssembly.instantiate(bytes,imports);
  }).catch(error=>{decoder=undefined; throw error;});
}

function target(pc: typeof Native, device: Native.GraphicsDevice, width: number, height: number, srgb: boolean) {
  const caps=device as Native.GraphicsDevice & Partial<Record<
    'extCompressedTextureASTC'|'extCompressedTextureS3TC'|'extCompressedTextureS3TC_SRGB'|'extCompressedTextureETC', unknown>>;
  // For unaligned base levels, avoid compressed upload restrictions.
  if (!(width%4 || height%4)) {
    if (caps.extCompressedTextureASTC)
      return [Format.cTFASTC_4x4_RGBA, srgb ? pc.PIXELFORMAT_ASTC_4x4_SRGB : pc.PIXELFORMAT_ASTC_4x4] as const;
    if (caps.extCompressedTextureS3TC && (!srgb || device.deviceType==='webgpu' || caps.extCompressedTextureS3TC_SRGB))
      return [Format.cTFBC3_RGBA, srgb ? pc.PIXELFORMAT_DXT5_SRGBA : pc.PIXELFORMAT_DXT5] as const;
    if (caps.extCompressedTextureETC)
      return [Format.cTFETC2_RGBA, srgb ? pc.PIXELFORMAT_ETC2_SRGBA : pc.PIXELFORMAT_ETC2_RGBA] as const;
  }
  return [Format.cTFRGBA32, srgb ? pc.PIXELFORMAT_SRGBA8 : pc.PIXELFORMAT_RGBA8] as const;
}

export async function openBasis(pc: typeof Native, device: Native.GraphicsDevice, bytes: ArrayBuffer,
  cap: number, options: {mipmaps?:boolean; srgb?:boolean; signal:AbortSignal}, budget: number) {
  const {signal}=options;
  signal.throwIfAborted();
  if (!(cap>=1) || !bytes.byteLength || bytes.byteLength>budget) throw Error('KTX2 exceeds the active memory budget.');
  const runtime=await openDecoder();
  signal.throwIfAborted();
  const reader=runtime.createKTX2Transcoder();
  try {
    if (!reader.init(new Uint8Array(bytes))) throw Error('Invalid KTX2/Basis payload.');
    const {width:w,height:h,levels:count,faces,layers,depth}=reader.getHeader();
    if (!w || !h || w>8192 || h>8192 || layers>1 || faces!==1 || depth>1 || count<1 ||
        count>1+Math.floor(Math.log2(Math.max(w,h)))) throw Error('Choose a flat 2D KTX2 texture.');
    let first=0;
    while ((Math.max(w,h)>>first) > cap) first++;
    if (first>=count) throw Error('Provide KTX2 mip levels for this texture size.');
    const width=Math.max(1,w>>first), height=Math.max(1,h>>first);
    const [out,format]=target(pc,device,width,height,options.srgb!==false);
    const size=(x:number,y:number)=>out===Format.cTFRGBA32 ? x*y*4 : Math.ceil(x/4)*Math.ceil(y/4)*16;
    const stop=options.mipmaps===false ? first+1 : count;
    let gpuBytes=0;
    for (let i=first;i<stop;i++) gpuBytes+=size(Math.max(1,w>>i),Math.max(1,h>>i));
    if (gpuBytes+bytes.byteLength>budget) throw Error('Choose a smaller texture level for this device.');
    if (!reader.startTranscoding()) throw Error('Unsupported KTX2 compression.');
    const levels: Uint8Array<ArrayBuffer>[]=[];
    for (let level=first;level<stop;level++) {
      signal.throwIfAborted();
      const result=reader.transcodeImageLevel({format:out,level});
      if (!result || result.data.byteLength!==size(Math.max(1,w>>level),Math.max(1,h>>level)))
        throw Error('Invalid KTX2 mip level.');
      // The next transcode reuses WASM memory.
      levels.push(Uint8Array.from(result.data));
    }
    const texture=new pc.Texture(device,{width,height,format,levels,mipmaps:levels.length>1,
      numLevels:levels.length,minFilter:levels.length>1 ? pc.FILTER_LINEAR_MIPMAP_LINEAR : pc.FILTER_LINEAR});
    return {texture,gpuBytes};
  } finally { reader.dispose(); }
}
