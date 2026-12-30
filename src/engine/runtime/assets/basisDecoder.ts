import { BasisUniversal, TranscoderTextureFormat as Format } from '@h00w/basis-universal-transcoder';
import {ktxLayout,type Target} from './ktxLayout';

declare const __BASIS_WASM__: string;

let decoder: Promise<BasisUniversal> | undefined;
function openDecoder() {
  return decoder ??= BasisUniversal.getInstance(async imports => {
    const bytes=Uint8Array.from(atob(__BASIS_WASM__), c=>c.charCodeAt(0));
    return WebAssembly.instantiate(bytes,imports);
  }).catch(error=>{decoder=undefined; throw error;});
}

const formats:Record<Target,Format>={
  astc:Format.cTFASTC_4x4_RGBA,bc3:Format.cTFBC3_RGBA,etc2:Format.cTFETC2_RGBA,rgba:Format.cTFRGBA32
};

export interface Request {
  bytes:ArrayBuffer;
  cap:number;
  budget:number;
  mipmaps:boolean;
  srgb:boolean;
  caps:Parameters<typeof ktxLayout>[0];
}

export async function decode({bytes,cap,budget,caps,srgb,mipmaps}:Request) {
  const runtime=await openDecoder();
  const reader=runtime.createKTX2Transcoder();
  try {
    if (!reader.init(new Uint8Array(bytes))) throw Error('Invalid KTX2/Basis payload.');
    const {width:w,height:h,levels:count,faces,layers,depth}=reader.getHeader();
    if (!w || !h || w>8192 || h>8192 || layers>1 || faces!==1 || depth>1 || count<1 ||
        count>1+Math.floor(Math.log2(Math.max(w,h)))) throw Error('Choose a flat 2D KTX2 texture.');
    const layout=ktxLayout(caps,{width:w,height:h,ktx2:{mipCount:count}},cap,srgb,mipmaps);
    if (!layout) throw Error('Provide KTX2 mip levels for this texture size.');
    const {first,stop,width,height,target,gpuBytes}=layout;
    if (gpuBytes+bytes.byteLength>budget) throw Error('Choose a smaller texture level for this device.');
    if (!reader.startTranscoding()) throw Error('Unsupported KTX2 compression.');
    const levels:Uint8Array<ArrayBuffer>[]=[];
    for (let level=first;level<stop;level++) {
      const result=reader.transcodeImageLevel({format:formats[target],level});
      const x=Math.max(1,w>>level),y=Math.max(1,h>>level);
      const size=target==='rgba' ? x*y*4 : Math.ceil(x/4)*Math.ceil(y/4)*16;
      if (!result || result.data.byteLength!==size) throw Error('Invalid KTX2 mip level.');
      // The next transcode reuses WASM memory.
      levels.push(Uint8Array.from(result.data));
    }
    return {width,height,target,levels,gpuBytes};
  } finally { reader.dispose(); }
}

export type Decoded=Awaited<ReturnType<typeof decode>>;
export function start(port:Pick<Worker,'onmessage'|'postMessage'>) {
  port.onmessage=async ({data}:MessageEvent<Request>)=>{
    try {
      const value=await decode(data);
      port.postMessage({value},value.levels.map(level=>level.buffer));
    } catch(error) {
      port.postMessage({error:error instanceof Error ? error.message : 'KTX2 decoding failed.'});
    }
  };
}
