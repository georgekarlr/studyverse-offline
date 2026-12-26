// Guest only. The compiler grants worker-src blob: only for projects that
// explicitly request a worker. Use createDecoders(url => createWorker(url)).
import { sources } from 'studyverse:decoder-sources';
const instances = new Set();
let closed = false;
globalThis.__STUDYVERSE_REGISTER_CLEANUP__?.(() => {
  closed=true;
  for (const instance of instances) instance.dispose();
});

export function createDecoders(spawn) {
  if (closed || typeof spawn!=='function' || instances.size>=2) throw Error('Use one decoder set per scene with a worker factory.');
  let worker, handle, kind, timer, active, idle, disposed=false;
  const queue=[];
  let bytes=0, cancelTurn=null;
  const small=typeof navigator==='object' && navigator.deviceMemory>0 && navigator.deviceMemory<=2;
  // Optional jobs wait for a browser idle turn. A foreground request can take
  // the slot immediately, without terminating an already running decode.
  function defer() {
    if (cancelTurn) return;
    const supported=typeof requestIdleCallback==='function' && typeof cancelIdleCallback==='function';
    const start=()=>{cancelTurn=null;pump(true);};
    const id=supported ? requestIdleCallback(start,{timeout:180}) : setTimeout(start,16);
    cancelTurn=()=>{
      if (supported) cancelIdleCallback(id); else clearTimeout(id);
      cancelTurn=null;
    };
  }
  function terminate() {
    clearTimeout(idle);
    if (handle && handle!==worker && typeof handle.dispose==='function') handle.dispose();
    else worker?.terminate();
    worker=handle=kind=null;
  }
  function finish(job,error,result) {
    if (job!==active) return;
    active=null;
    clearTimeout(timer);
    job.signal?.removeEventListener('abort',job.abort);
    bytes-=job.size;
    if (error) { terminate(); job.reject(error); }
    else job.resolve(result);
    if (queue.length) pump();
    else if (worker) idle=setTimeout(terminate,small ? 2500 : 15000);
  }
  function pump(idleTurn=false) {
    if (active || disposed || !queue.length) return;
    const next=queue.findIndex(job=>!job.background);
    if (next<0 && !idleTurn) return defer();
    cancelTurn?.();
    clearTimeout(idle);
    const job=active=queue.splice(Math.max(0,next),1)[0];
    try {
      if (!worker || kind!==job.kind) {
        terminate();
        const url=URL.createObjectURL(new Blob([sources[job.kind]],{type:'text/javascript'}));
        try { handle=spawn(url); } finally { URL.revokeObjectURL(url); }
        worker=handle?.worker || handle;
        kind=job.kind;
        if (!worker?.postMessage) throw Error('Provide url => createWorker(url) from studyverse/sdk.');
      }
      worker.onerror=worker.onmessageerror=()=>finish(job,Error('Offline decoder worker failed.'));
      worker.onmessage=({data})=>finish(job,data.error ? Error(data.error) : null,data.result);
      timer=setTimeout(()=>finish(job,Error('Decoder exceeded its time budget.')),30000);
      worker.postMessage({buffer:job.buffer,options:job.options},[job.buffer]);
    } catch (error) { finish(job,error); }
  }
  function submit(kind,input,options,signal,priority) {
    return new Promise((resolve,reject)=>{
      if (disposed || signal?.aborted) throw Error('Decoding stopped.');
      if (!(input instanceof ArrayBuffer || input instanceof Uint8Array) || !input.byteLength ||
          input.byteLength>(kind==='basis'?32:16)*1024*1024 || bytes+input.byteLength>32*1024*1024 || queue.length>=8)
        throw Error('Use smaller buffers or wait for queued decodes.');
      // Never detach a broker-owned buffer or transfer unrelated view bytes.
      const buffer=new Uint8Array(input instanceof ArrayBuffer ? new Uint8Array(input) : input).buffer;
      const job={kind,buffer,background:priority==='background',size:buffer.byteLength,options,signal,resolve,reject,abort(){
        const error=Error('Decoding cancelled.');
        if (active===job) return finish(job,error);
        const index=queue.indexOf(job);
        if (index!==-1) {
          queue.splice(index,1);
          bytes-=job.size;
          if (!queue.length) {
            cancelTurn?.();
            if (!active && worker) terminate();
          }
          reject(error);
        }
      }};
      signal?.addEventListener('abort',job.abort,{once:true});
      bytes+=job.size;
      queue.push(job);
      pump();
    });
  }
  function dispose() {
    if (disposed) return;
    disposed=true;
    cancelTurn?.();
    instances.delete(api);
    for (const job of queue.splice(0)) {
      job.signal?.removeEventListener('abort',job.abort);
      job.reject(Error('Decoder disposed.'));
    }
    if (active) finish(active,Error('Decoder disposed.'));
    terminate();
  }
  const api=Object.freeze({
    dispose,
    draco:(input,{signal,priority}={})=>submit('draco',input,{},signal,priority),
    meshopt:(input,{count,stride,mode='ATTRIBUTES',filter='NONE',signal,priority}={})=>submit('meshopt',input,{count,stride,mode,filter},signal,priority),
    async ktx2(input,{formats=[],maxSize=4096,maxBytes=96*1024*1024,signal,priority,original=false}={}) {
      if (!Number.isSafeInteger(maxBytes) || maxBytes<1 || maxBytes>96*1024*1024)
        throw Error('Choose a texture byte budget up to 96 MiB.');
      if (!Number.isInteger(maxSize) || maxSize<1 || maxSize>4096 || !Array.isArray(formats)) throw Error('Invalid texture options.');
      const preferred=original ? maxSize : globalThis.StudyVerseAssets?.getTextureLimit?.();
      const targetSize=Number.isInteger(preferred) && preferred>0 ? Math.min(maxSize,preferred) : maxSize;
      const supported=['astc','bc7','etc2','s3tc'].filter(id=>formats.includes(id));
      const result=await submit('basis',input,{maxSize,targetSize,maxBytes,formats:supported},signal,priority);
      if (signal?.aborted) throw Error('Texture cancelled.');
      if (result.avoidedBytes>0) globalThis.StudyVerseAssets?.reportTextureSavings?.(result.avoidedBytes);
      return result;
    },
  });
  instances.add(api);
  return api;
}
