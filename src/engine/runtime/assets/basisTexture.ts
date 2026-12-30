// Only a named loadKtx2 import links this offline package. Keep the device,
// registry and native texture on the rendering thread.
import type * as Native from 'playcanvas';
import type {Request,Decoded} from './basisDecoder';
declare function makeBasisDecoder():typeof import('./basisDecoder');

let worker:Worker|undefined;
let local:ReturnType<typeof makeBasisDecoder>|undefined;
let closed=false;
let pending=Promise.resolve();
let cancel:((reason:unknown)=>void)|undefined;

function stop(){
  worker?.terminate();
  worker=undefined;
}
if (typeof window!=='undefined') {
  (window as Window & {__STUDYVERSE_REGISTER_CLEANUP__?:(fn:()=>void)=>void})
    .__STUDYVERSE_REGISTER_CLEANUP__?.(()=>{
      closed=true;
      cancel?.(Error('Texture loading ended.'));
      stop();
      local=undefined;
    });
}

function createWorker(){
  if (typeof Worker!=='function' || typeof URL.createObjectURL!=='function') return;
  const url=URL.createObjectURL(new Blob(['(',makeBasisDecoder.toString(),')().start(self);'],
    {type:'text/javascript'}));
  try {return new Worker(url);}
  catch {return;}
  finally {URL.revokeObjectURL(url);}
}

// Serialize jobs so one guest needs only one WASM heap. A cancelled active
// transcode releases its worker immediately, leaving queued buffers intact.
function transcode(request:Request,signal:AbortSignal):Promise<Decoded>{
  signal.throwIfAborted();
  if (closed) throw Error('Texture loading ended.');
  if (!worker && !local) worker=createWorker();
  if (!worker) return (local ??= makeBasisDecoder()).decode(request);
  const channel=worker;
  return new Promise((resolve,reject)=>{
    const abort=()=>cancel?.(signal.reason);
    function clear(){
      signal.removeEventListener('abort',abort);
      channel.onmessage=channel.onerror=channel.onmessageerror=null;
      cancel=undefined;
    }
    cancel=reason=>{clear();stop();reject(reason);};
    signal.addEventListener('abort',abort,{once:true});
    channel.onmessage=({data})=>{
      clear();
      if (data.error) reject(Error(data.error));
      else resolve(data.value);
    };
    channel.onmessageerror=channel.onerror=()=>cancel?.(Error('Texture worker failed.'));
    try {channel.postMessage(request,[request.bytes]);}
    catch(error){cancel(error);}
  });
}

export async function openBasis(pc:typeof Native, device:Native.GraphicsDevice, bytes:ArrayBuffer,
  cap:number, options:{mipmaps?:boolean; srgb?:boolean; signal:AbortSignal}, budget:number){
  const {signal}=options;
  signal.throwIfAborted();
  if (!(cap>=1) || !bytes.byteLength || bytes.byteLength>budget) throw Error('KTX2 exceeds the active memory budget.');
  const srgb=options.srgb!==false;
  const d=device as Native.GraphicsDevice & Request['caps'];
  const caps={
    deviceType:d.deviceType,
    extCompressedTextureASTC:!!d.extCompressedTextureASTC,
    extCompressedTextureS3TC:!!d.extCompressedTextureS3TC,
    extCompressedTextureS3TC_SRGB:!!d.extCompressedTextureS3TC_SRGB,
    extCompressedTextureETC:!!d.extCompressedTextureETC,
  };
  const next=pending.then(()=>transcode({bytes,cap,budget,caps,srgb,mipmaps:options.mipmaps!==false},signal));
  pending=next.then(()=>{},()=>{});
  const {width,height,levels,target,gpuBytes}=await next;
  signal.throwIfAborted();
  if (closed) throw Error('Texture loading ended.');
  const format={
    astc:srgb ? pc.PIXELFORMAT_ASTC_4x4_SRGB : pc.PIXELFORMAT_ASTC_4x4,
    bc3:srgb ? pc.PIXELFORMAT_DXT5_SRGBA : pc.PIXELFORMAT_DXT5,
    etc2:srgb ? pc.PIXELFORMAT_ETC2_SRGBA : pc.PIXELFORMAT_ETC2_RGBA,
    rgba:srgb ? pc.PIXELFORMAT_SRGBA8 : pc.PIXELFORMAT_RGBA8
  }[target];
  const texture=new pc.Texture(device,{width,height,format,levels,mipmaps:levels.length>1,
    numLevels:levels.length,minFilter:levels.length>1 ? pc.FILTER_LINEAR_MIPMAP_LINEAR : pc.FILTER_LINEAR});
  return {texture,gpuBytes};
}
