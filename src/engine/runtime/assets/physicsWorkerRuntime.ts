// Guest-only, one self-contained module and one in-flight batch per worker.
// No host imports, shared memory or external worker URLs.
export const PHYSICS_WORKER_RUNTIME = String.raw`
  async function __createPhysicsWorker(path, options={}) {
    const {signal}=options;
    __checkAssetWork(signal);
    if (typeof Worker!=='function') throw Error('Background physics is unavailable.');
    const module=await __compileProjectWasm(path);
    __checkAssetWork(signal);
    if (__largeTasks.size>=2) throw Error('Wait for another background task to finish.');
    if (WebAssembly.Module.imports(module).length) throw Error('Choose a self-contained physics module.');
    const timeout=Math.max(100,Math.min(30000,Number(options.timeoutMs)||5000));
    function workerMain() {
      let api;
      self.onmessage=async function(event) {
        try {
          const job=event.data;
          if (!api) {
            api=(await WebAssembly.instantiate(job.module,{})).exports;
            if (!(api.memory instanceof WebAssembly.Memory)) throw Error();
            self.postMessage({ready:true});
            return;
          }
          const {name,args,offset,buffer}=job;
          if (typeof api[name]!=='function') throw Error();
          const bytes=new Uint8Array(buffer);
          new Uint8Array(api.memory.buffer,offset,bytes.length).set(bytes);
          api[name](...args);
          // A WASM call can grow memory and detach the old view.
          bytes.set(new Uint8Array(api.memory.buffer,offset,bytes.length));
          self.postMessage({buffer},[buffer]);
        } catch {self.postMessage({failed:true});}
      };
    }
    const url=URL.createObjectURL(new Blob(['(',workerMain.toString(),')()'],{type:'text/javascript'}));
    let worker, pending=null, closed=false;
    try {worker=new Worker(url);} finally {URL.revokeObjectURL(url);}
    function dispose() {
      if (closed) return;
      closed=true;
      __largeTasks.delete(dispose);
      signal?.removeEventListener('abort',dispose);
      worker.terminate();
      if (pending) {
        clearTimeout(pending.timer);
        pending.reject(Error('Physics worker stopped or failed.'));
        pending=null;
      }
    }
    function send(message,transfer) {
      return new Promise((resolve,reject)=>{
        if (pending || closed) throw Error('Wait for the previous physics batch or start a new worker.');
        pending={resolve,reject,timer:setTimeout(dispose,timeout)};
        try {worker.postMessage(message,transfer);} catch {dispose();}
      });
    }
    worker.onmessage=({data})=>{
      if (closed || !pending) return;
      if (data?.failed || (!data?.ready && !(data?.buffer instanceof ArrayBuffer))) return dispose();
      clearTimeout(pending.timer);
      const job=pending;
      pending=null;
      job.resolve(data.ready ? null : new Float64Array(data.buffer));
    };
    worker.onerror=worker.onmessageerror=dispose;
    __largeTasks.add(dispose);
    signal?.addEventListener('abort',dispose,{once:true});
    await send({module},[]);
    async function step(name,values,args=[],offset=0) {
      if (closed || pending) throw Error('Physics worker busy or stopped.');
      if (typeof name!=='string' || !name || name.length>128 || !(values instanceof Float64Array) ||
          !values.length || values.byteLength>65536 || !Number.isSafeInteger(offset) || offset<0 || offset%8 ||
          !Array.isArray(args) || args.length>64 || !args.every(Number.isFinite))
        throw Error('Use one bounded physics batch and finite numeric arguments.');
      const buffer=new Float64Array(values).buffer;
      return send({name,args,offset,buffer},[buffer]);
    }
    return Object.freeze({step,dispose,get busy(){return !!pending;}});
  }
`;
