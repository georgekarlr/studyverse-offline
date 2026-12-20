// Emitted inside the isolated guest. All reads still use the launch's broker.
export const PROGRESSIVE_ASSET_RUNTIME = String.raw`
  const __assetJobs = new Set();
  function __checkAssetWork(signal) {
    if (__assetDisposed || signal?.aborted) throw Error('Asset loading stopped.');
  }

  // Do not allocate large contiguous buffers or start another full bitmap
  // decode until the previous job settles. Queued jobs own no asset bytes.
  function __assetLane() {
    const waiting = [];
    let busy = false;
    function pump() {
      if (busy || __assetDisposed || !waiting.length) return;
      const next = waiting.findIndex(job => !job.background);
      const [job] = waiting.splice(Math.max(0,next),1);
      job.detach();
      busy = true;
      Promise.resolve().then(() => {
        __checkAssetWork(job.signal);
        return job.run();
      }).then(job.resolve,job.reject).finally(() => {busy=false;pump();});
    }
    __assetJobs.add(() => {
      for (const job of waiting.splice(0)) {
        job.detach();
        job.reject(Error('Asset runtime disposed.'));
      }
    });
    return (opts,run) => new Promise((resolve,reject) => {
      const signal = opts?.signal;
      __checkAssetWork(signal);
      if (waiting.length>=16) throw Error('Too many pending loads. Load the scene in stages.');
      const job = {run,resolve,reject,signal,background:opts?.priority==='background',
        detach:()=>signal?.removeEventListener('abort',cancel)};
      function cancel() {
        const index = waiting.indexOf(job);
        if (index<0) return;
        waiting.splice(index,1);
        job.detach();
        reject(Error('Asset loading stopped.'));
      }
      waiting.push(job);
      signal?.addEventListener('abort',cancel,{once:true});
      pump();
    });
  }
  const __queueLargeRead = __assetLane();
  const __queueBitmap = __assetLane();

  function __idleAssetTurn(signal) {
    return new Promise((resolve,reject) => {
      __checkAssetWork(signal);
      const idle = typeof requestIdleCallback==='function' && typeof cancelIdleCallback==='function';
      const id = idle ? requestIdleCallback(done,{timeout:180}) : setTimeout(done,16);
      function done() {signal.removeEventListener('abort',cancel);resolve();}
      function cancel() {
        if (idle) cancelIdleCallback(id); else clearTimeout(id);
        reject(Error('Asset loading stopped.'));
      }
      signal.addEventListener('abort',cancel,{once:true});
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
    let loaded=0,failed=0,closed=false;
    const controller = new AbortController(), signal=controller.signal;
    const cancel = () => controller.abort();
    const status = phase => Object.freeze({phase,loaded,failed,total:seen.size});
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
      progress(priority);
    }
    async function finish() {
      try {
        for (const path of later) {
          await __idleAssetTurn(signal);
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
      async function worker() {
        while (cursor<first.length) await run(first[cursor++],'required');
      }
      await Promise.all([worker(),worker()]);
      __checkAssetWork(signal);
      progress('ready');
      return Object.freeze({cancel,finished:finish()});
    } catch (error) {cancel();close();throw error;}
  }
`;
