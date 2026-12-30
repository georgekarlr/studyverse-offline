// Emitted inside the isolated guest. All reads still use the launch's broker.
export const ASSET_HINTS = String.raw`
  const __assetJobs = new Set();
  // Immutable hints are shared by the asset queues and the lazy SDK.
  const {deviceMemory:__assetRam=0,hardwareConcurrency:__assetThreads=0}=
    typeof navigator==='object' ? navigator : {};
  const __lowMemory=__assetRam>0 && __assetRam<=2;
  function __smallWorkingSet() {
    const budget=__policy?.workingSetBudgetBytes;
    return __underPressure || __lowMemory || (budget>0 && budget<=64*1024*1024);
  }
  function __checkAssetWork(signal) {
    if (__assetDisposed || signal?.aborted) throw Error('Asset loading stopped.');
  }

`;

export const ASSET_LANES=String.raw`
  function __bitmapReadBudget(){
    return Math.min(16*__chunkBytes,(__policy?.workingSetBudgetBytes || 96*__chunkBytes)/8);
  }

  // The read lane reserves encoded bytes through decode, including time
  // waiting for the decoder. A large file always has a way to run alone.
  function __assetLane(maxQueued=16,parallelReads=false) {
    const waiting=[];
    let active=0,reserved=0;
    function run(job){
      job.detach();
      active++;
      reserved+=job.bytes;
      Promise.resolve().then(() => {
        __checkAssetWork(job.signal);
        return job.run();
      }).then(job.resolve,job.reject).finally(() => {
        active--;
        reserved-=job.bytes;
        pump();
      });
    }
    function pump() {
      if (__assetDisposed || !waiting.length) return;
      const limit=!parallelReads || __underPressure ? 1 : __smallWorkingSet() ? 2 : __maxConcurrentGuestRequests;
      const budget=parallelReads ? __bitmapReadBudget() : 0;
      while (active<limit && waiting.length) {
        const index=Math.max(0,waiting.findIndex(job=>!__isBackground(job.opts)));
        const job=waiting[index];
        if (active && (reserved+job.bytes>budget || (__isBackground(job.opts) && active>=limit/2))) break;
        waiting.splice(index,1);
        run(job);
      }
    }
    __assetJobs.add(() => {
      for (const job of waiting.splice(0)) {
        job.detach();
        job.reject(Error('Asset runtime disposed.'));
      }
    });
    return (opts,run,bytes=0) => new Promise((resolve,reject) => {
      const signal = opts?.signal;
      __checkAssetWork(signal);
      if (waiting.length>=maxQueued) throw Error('Too many pending loads. Load the scene in stages.');
      const work=__loadContexts.get(signal);
      if (work?.background) work.pump=pump;
      const job = {run,resolve,reject,signal,bytes,opts,detach(){
        if (work?.pump===pump) work.pump=null;
        signal?.removeEventListener('abort',cancel);
      }};
      function cancel() {
        const index = waiting.indexOf(job);
        if (index<0) return;
        waiting.splice(index,1);
        job.detach();
        reject(Error('Asset loading stopped.'));
        pump();
      }
      waiting.push(job);
      signal?.addEventListener('abort',cancel,{once:true});
      pump();
    });
  }
`;

export const BITMAP_LANES=String.raw`
  const __queueBitmapRead = __assetLane(16,true);
  // Standalone textures and embedded model images share one decoder.
  const __queueBitmap = __assetLane(128+__maxConcurrentGuestRequests);

`;

export const ASSET_TURNS=String.raw`
  // Only queued optional stages wait. Never block a shared in-flight read
  // that may be needed by a newly requested destination.
  const __idleTurns=new Set();
  let __gamePaused=false;
  function __syncAssetTurns(paused=__gamePaused) {
    __gamePaused=paused;
    for (const schedule of __idleTurns) schedule();
  }
  function __backgroundBlocked() {
    return __gamePaused || (typeof document!=='undefined' && document.hidden);
  }
`;

export const PROGRESSIVE_ASSET_RUNTIME=String.raw`
  function __idleAssetTurn(signal) {
    return new Promise((resolve,reject) => {
      __checkAssetWork(signal);
      const idle = typeof requestIdleCallback==='function' && typeof cancelIdleCallback==='function';
      let id=null;
      function unschedule() {
        if (id===null) return;
        if (idle) cancelIdleCallback(id); else clearTimeout(id);
        id=null;
      }
      function finish() {
        __idleTurns.delete(schedule);
        signal.removeEventListener('abort',cancel);
        resolve();
      }
      function cancel() {
        unschedule();
        __idleTurns.delete(schedule);
        reject(Error('Asset loading stopped.'));
      }
      function schedule() {
        if (__underPressure) {unschedule();finish();return;}
        if (__backgroundBlocked()) {unschedule();return;}
        if (id===null) id=idle ? requestIdleCallback(finish,{timeout:180}) : setTimeout(finish,16);
      }
      signal.addEventListener('abort',cancel,{once:true});
      __idleTurns.add(schedule);
      schedule();
    });
  }

  // Callers decide which resources are essential and own the loaded results.
  // Awaiting the first phase never waits for optional scene content.
  let __activeStages = 0;
  async function __loadProgressive(opts = {}) {
    __checkAssetWork(opts.signal);
    const {required=[],background=[],load,onProgress}=opts;
    if (typeof load!=='function' || !Array.isArray(required) || !Array.isArray(background) ||
        required.length+background.length>2048 || __activeStages>=4)
      throw Error('Use a bounded scene list and a load callback.');
    const seen = new Set();
    function paths(list) {
      const result = [];
      for (const path of list) {
        const clean = __normAssetPath(path);
        if (!__assetManifest.has(clean)) throw Error('Choose a declared project asset.');
        if (!seen.has(clean)) {seen.add(clean);result.push(clean);}
      }
      return result;
    }
    const first=paths(required),later=paths(background);
    const sizeOf = path => __assetManifest.get(path).byteLength;
    const totalBytes = Array.from(seen).reduce((sum,path)=>sum+sizeOf(path),0);
    let loaded=0,loadedBytes=0,failed=0,skipped=0,closed=false;
    const controller = new AbortController(), signal=controller.signal;
    const cancel = () => controller.abort();
    const status = phase => Object.freeze({phase,loaded,failed,skipped,total:seen.size,loadedBytes,totalBytes});
    function progress(phase) {
      if (!signal.aborted && typeof onProgress==='function') {
        try {onProgress(status(phase));} catch {}
      }
    }
    function close() {
      if (closed) return;
      closed=true;
      __activeStages--;
      __assetJobs.delete(cancel);
      opts.signal?.removeEventListener('abort',cancel);
    }
    async function run(path,priority) {
      __checkAssetWork(signal);
      await load(path,{signal,priority});
      __checkAssetWork(signal);
      loaded++;
      loadedBytes+=sizeOf(path);
      progress(priority);
    }
    async function finish() {
      try {
        for (const path of later) {
          do {await __idleAssetTurn(signal);} while (!__underPressure && __backgroundBlocked());
          // Optional content must not keep a pressure-bound stage open forever.
          if (__underPressure) {
            skipped=seen.size-loaded-failed;
            break;
          }
          try {await run(path,'background');}
          catch { __checkAssetWork(signal);failed++;progress('background'); }
        }
        __checkAssetWork(signal);
        progress('complete');
        return status('complete');
      } catch {return status('cancelled');}
      finally {close();}
    }
    __activeStages++;
    __assetJobs.add(cancel);
    opts.signal?.addEventListener('abort',cancel,{once:true});
    try {
      let cursor=0;
      // Small rasters already share a byte budget and a single decoder.
      // Custom mixed stages retain the lower limit for parallel decoding.
      let width=__maxConcurrentGuestRequests;
      const smallImage=__bitmapReadBudget()/width;
      if (__smallWorkingSet()) width=1;
      else for (const path of first) {
        const meta=__assetManifest.get(path);
        if (meta.byteLength>=16*__chunkBytes) {width=1;break;}
        if (meta.byteLength>smallImage || !__rasterTypes.has(meta.mimeType || meta.mediaType)) width=2;
      }
      async function worker(index) {
        while (cursor<first.length) {
          if (index && __smallWorkingSet()) return;
          await run(first[cursor++],'required');
        }
      }
      const workers=[];
      for (let i=0;i<Math.min(width,first.length);i++) workers.push(worker(i));
      await Promise.all(workers);
      __checkAssetWork(signal);
      progress('ready');
      return Object.freeze({cancel,finished:finish()});
    } catch (error) {cancel();close();throw error;}
  }
`;
