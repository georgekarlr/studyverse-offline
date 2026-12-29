// Guest-only helpers. No external URLs, host credentials or file system access.
export const LARGE_GAME_RUNTIME = String.raw`
  const __largeTasks = new Set();
  const __lodControllers = new Set();
  const __chunkBytes = 1024 * 1024;
  // Leave headroom for simultaneous scene and UI reads under the managed
  // host's refillable 32 MiB/s allowance. Never bypass the host ledger.
  let __streamCredit = 128 * __chunkBytes, __streamAt = performance.now();
  async function __paceStream(length, signal) {
    while (true) {
      if (__assetDisposed || signal?.aborted) throw Error('Asset stream stopped.');
      const now = performance.now();
      __streamCredit = Math.min(128 * __chunkBytes, __streamCredit + Math.max(0,now-__streamAt)*30*__chunkBytes/1000);
      __streamAt = now;
      if (__streamCredit >= length) { __streamCredit -= length; return; }
      await new Promise(resolve => setTimeout(resolve,Math.ceil((length-__streamCredit)*1000/(30*__chunkBytes))));
    }
  }
  async function* __streamAsset(path, opts = {}) {
    const clean = __normAssetPath(path);
    const entry = __assetManifest.get(clean);
    if (!entry) throw Error('Choose a declared asset.');
    const start = opts.offset ?? 0;
    const count = opts.length ?? (entry.byteLength - start);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(count) ||
        start < 0 || count < 0 || start > entry.byteLength - count) throw Error('Invalid stream bounds.');
    const end = start + count;
    __checkAssetWork(opts.signal);
    const controller=new AbortController(), signal=controller.signal;
    const cancel=()=>controller.abort();
    opts.signal?.addEventListener('abort',cancel,{once:true});
    async function read(at,priority) {
      const length=Math.min(__chunkBytes,end-at);
      await __paceStream(length,signal);
      __checkAssetWork(signal);
      return __requestRangeFromHost(clean,at,length,{signal,priority,revision:opts.revision});
    }
    let ahead=null;
    try {
      for (let at=start;at<end;at+=__chunkBytes) {
        __checkAssetWork(signal);
        const bytes=await (ahead || read(at,opts.priority));
        ahead=null;
        __checkAssetWork(signal);
        if (opts.readAhead===true && at+__chunkBytes<end && !__smallWorkingSet() &&
            __pendingAssetRequests.size<2 && !__queuedAssetRequests.length) {
          ahead=read(at+__chunkBytes,'background');
          // The consumer may pause or stop before requesting another chunk.
          ahead.catch(()=>{});
        }
        yield bytes;
      }
    } finally {
      cancel();
      opts.signal?.removeEventListener('abort',cancel);
    }
  }

  // Gather nearby model sections into bounded broker requests. Return exact
  // independent slices in the caller's order, even for overlapping ranges.
  async function __readRanges(path,ranges,opts={}) {
    __checkAssetWork(opts.signal);
    const clean=__normAssetPath(path),meta=__assetManifest.get(clean);
    if (!meta || !Array.isArray(ranges) || ranges.length>128) throw Error('Choose up to 128 project asset ranges.');
    const plan=[];
    let total=0;
    for(let i=0;i<ranges.length;i++){
      const {offset,length}=ranges[i]||{};
      if (!Number.isSafeInteger(offset) || offset<0 || !Number.isSafeInteger(length) ||
          length<1 || length>__chunkBytes || offset>meta.byteLength-length ||
          (total+=length)>8*__chunkBytes) throw Error('Asset range batch exceeds bounds.');
      plan.push({offset,end:offset+length,i});
    }
    plan.sort((a,b)=>a.offset-b.offset);
    const result=new Array(plan.length);
    for (let i=0;i<plan.length;) {
      const start=plan[i].offset;
      let end=plan[i].end,j=i+1;
      while (j<plan.length && plan[j].offset<=end+256 && plan[j].end-start<=__chunkBytes) {
        end=Math.max(end,plan[j++].end);
      }
      await __paceStream(end-start,opts.signal);
      const data=await __requestRangeFromHost(clean,start,end-start,opts);
      __checkAssetWork(opts.signal);
      for (;i<j;i++) {
        const r=plan[i];
        result[r.i]=data.slice(r.offset-start,r.end-start);
      }
    }
    return result;
  }

  // Existing loaders can still request one contiguous model. Only one large
  // reconstruction may run at once. Stream world data directly when possible.
  async function __readLargeAsset(path, size, opts) {
    if (size > 256 * __chunkBytes || !__v2RangeSupported) throw Error('Large assets require a range-capable source.');
    return __queueLargeRead(opts, async () => {
      const out = new Uint8Array(size);
      let offset = 0;
      for await (const part of __streamAsset(path, {signal:opts?.signal,revision:opts?.revision,priority:opts?.priority,readAhead:opts?.readAhead ?? (opts?.priority!=='background')})) {
        out.set(part, offset);
        offset += part.length;
        opts?.onProgress?.(offset,size);
      }
      __checkAssetWork(opts?.signal);
      if (offset !== size) throw Error('Incomplete asset stream.');
      return out;
    });
  }

  // Each job gets a fresh instance, a bounded lifetime and numeric inputs.
  // Imported functions and shared memory are deliberately unavailable here.
  async function __runWasm(path, name, args = [], opts = {}) {
    if (!Array.isArray(args) || args.length > 64 || args.some(v => typeof v !== 'bigint' && !Number.isFinite(v))
        || typeof name !== 'string' || !name || name.length > 256) throw Error('Invalid WebAssembly task.');
    if (typeof Worker !== 'function') throw Error('This device cannot start a background worker.');
    if (opts.signal?.aborted) throw Error('WebAssembly task stopped.');
    const module = await __compileProjectWasm(path);
    if (__assetDisposed || opts.signal?.aborted) throw Error('WebAssembly task stopped.');
    if (__largeTasks.size >= 2) throw Error('Wait for a background task to finish.');
    if (WebAssembly.Module.imports(module).length) throw Error('Background tasks require a self-contained module.');
    const source = 'self.onmessage=async function(e){try{const {module,name,args}=e.data;const instance=await WebAssembly.instantiate(module,{});const fn=instance.exports[name];if(typeof fn!=="function")throw Error();const value=fn(...args);self.postMessage({ok:true,value})}catch{self.postMessage({ok:false})}}';
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(new Blob([source], {type:'text/javascript'}));
      let worker, timer, done = false;
      function finish(ok, value) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        __largeTasks.delete(cancel);
        opts.signal?.removeEventListener('abort', cancel);
        worker?.terminate();
        URL.revokeObjectURL(url);
        if (ok) resolve(value);
        else reject(Error('Background WebAssembly task stopped or failed.'));
      }
      function cancel() { finish(false); }
      try {
        worker = new Worker(url);
        __largeTasks.add(cancel);
        opts.signal?.addEventListener('abort', cancel, {once:true});
        worker.onerror = worker.onmessageerror = cancel;
        worker.onmessage = e => finish(e.data?.ok === true, e.data?.value);
        timer = setTimeout(cancel, Math.min(30000, Math.max(100, Number(opts.timeoutMs) || 10000)));
        worker.postMessage({module, name, args});
      } catch { cancel(); }
    });
  }

  // Levels are ordered nearest first. The renderer owns its meshes and supplies
  // a disposal hook. Retain the current model until the replacement is ready.
  function __createLod(levels, options) {
    if (__assetDisposed || !Array.isArray(levels) || !levels.length || levels.length > 16 ||
        typeof options?.load !== 'function' || typeof options?.unload !== 'function' ||
        typeof options?.show !== 'function') throw Error('Provide LOD levels and load, show and unload callbacks.');
    const entries = levels.map((l,i) => {
      const path = __normAssetPath(l.path);
      if (!__assetManifest.has(path) || !Number.isFinite(l.distance) ||
          (i ? l.distance <= levels[i-1].distance : l.distance !== 0)) throw Error('Use ascending LOD distances starting at zero.');
      return {path, distance:l.distance};
    });
    let active = -1, current, pending, disposed = false;
    function drop(index, value) {
      if (index < 0) return;
      try { options.unload(value); } finally { __studyVerseAssetsApi.release(entries[index].path); }
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      __lodControllers.delete(dispose);
      pending?.controller.abort();
      pending = null;
      drop(active, current);
      current = null;
    }
    __lodControllers.add(dispose);
    function update(distance, tier = 'auto') {
      if (disposed || !Number.isFinite(distance) || distance < 0) return Promise.reject(Error('Invalid LOD update.'));
      // Auto follows live graphics choices on the next camera update. Explicit
      // tiers keep their authored thresholds, including the existing deadband.
      if (tier==='auto') {
        const cap=__textureLimit();
        tier=__smallWorkingSet() || cap<=1024 ? 'low' : cap<=2048 ? 'medium' : 'high';
      }
      const d = distance * (tier === 'low' ? 2 : tier === 'medium' ? 1.4 : 1);
      let next = pending?.index ?? Math.max(0, active);
      const margin = pending || active >= 0 ? 0.08 : 0;
      while (next + 1 < entries.length && d >= entries[next+1].distance * (1 + margin)) next++;
      while (next && d < entries[next].distance * (1 - margin)) next--;
      if (pending?.index === next) return pending.promise;
      pending?.controller.abort();
      pending = null;
      if (active === next) return Promise.resolve(current);
      const job = {index:next, controller:new AbortController()};
      pending = job;
      job.promise = Promise.resolve().then(async () => {
        if (job !== pending) return;
        const value = await options.load(entries[next].path, job.controller.signal);
        if (disposed || job !== pending) { drop(next,value); return; }
        try { options.show(value); } catch (err) { drop(next,value); throw err; }
        const previous = active, old = current;
        active = next;
        current = value;
        drop(previous,old);
        return value;
      }).catch(err => { if (!job.controller.signal.aborted) throw err; })
        .finally(() => { if (pending === job) pending = null; });
      return job.promise;
    }
    return Object.freeze({update, dispose});
  }

  // Read only selected BC levels. PlayCanvas owns upload, sampling and context restoration.
  async function __loadDds(app, path, opts = {}) {
    const {pc} = __engineFor(app), device = app.graphicsDevice;
    const clean = __normAssetPath(path), meta = __assetManifest.get(clean);
    if (!meta || !/\.dds$/i.test(clean) || meta.byteLength < 128) throw Error('Choose a DDS texture.');
    if (!device.extCompressedTextureS3TC) throw Error('This GPU needs a fallback texture.');
    const hardware = Math.min(device.maxTextureSize,8192);
    const limit = Math.min(hardware,__textureLimit(opts));
    const header = await __requestRangeFromHost(clean, 0, 128, opts);
    const v = new DataView(header.buffer, header.byteOffset, 128);
    const word = n => v.getUint32(n, true);
    let w = word(16), h = word(12);
    const cc = word(84), levelCount = Math.max(1,word(28));
    const format = cc === 0x31545844 ? pc.PIXELFORMAT_DXT1 :
      cc === 0x33545844 ? pc.PIXELFORMAT_DXT3 :
      cc === 0x35545844 ? pc.PIXELFORMAT_DXT5 : 0;
    if (word(0) !== 0x20534444 || word(4) !== 124 || word(76) !== 32 || !(word(80)&4) ||
        !format || word(112) || word(24)>1 || !w || !h || w>8192 || h>8192 ||
        levelCount > 1 + Math.floor(Math.log2(Math.max(w,h)))) throw Error('Use a flat DXT1, DXT3 or DXT5 texture.');
    const mips = [];
    let offset = 128;
    for (let i=0;i<levelCount;i++) {
      const length = Math.ceil(w/4)*Math.ceil(h/4)*(cc === 0x31545844 ? 8 : 16);
      if (w <= hardware && h <= hardware) mips.push({offset,length,w,h});
      offset += length;
      w = Math.max(1,w>>1);
      h = Math.max(1,h>>1);
    }
    if (offset !== meta.byteLength || !mips.length || (mips[0].w & (mips[0].w-1)) ||
        (mips[0].h & (mips[0].h-1))) throw Error('Provide power-of-two mip levels that fit the device.');
    // A single-level or partial chain may have no advisory-size mip. Keep
    // its smallest usable level unless an explicit hard cap was requested.
    const first=mips.findIndex(m=>Math.max(m.w,m.h)<=limit);
    if (first<0 && opts.maxSize!=null && !opts.original) throw Error('No texture level fits the requested size.');
    mips.splice(0,first<0 ? mips.length-1 : first);
    const gpu=device.deviceType==='webgpu';
    if (gpu && (mips[0].w%4 || mips[0].h%4)) throw Error('Choose a block-aligned fallback texture.');
    const levels=new Array(mips.length);
    let texture,preview,released=false;
    function dispose() {
      if (released) return;
      released=true;
      app.off('destroy',dispose);
      __ddsDisposers.delete(dispose);
      preview?.destroy();
      texture?.destroy();
    }
    function create(first) {
      const chain=first ? levels.slice(first) : levels;
      return new pc.Texture(device,{
        width:mips[first].w,height:mips[first].h,format,levels:chain,
        mipmaps:chain.length>1,numLevels:chain.length,
        minFilter:chain.length>1 ? pc.FILTER_LINEAR_MIPMAP_LINEAR : pc.FILTER_LINEAR
      });
    }
    __ddsDisposers.add(dispose);
    app.once('destroy',dispose);
    try {
      // A single range can contain the entire small-mip tail. Each level
      // keeps a view into the response instead of another CPU allocation.
      let tail=mips.length;
      while (tail && offset-mips[tail-1].offset<=__chunkBytes) tail--;
      if (tail<mips.length) {
        const start=mips[tail].offset;
        await __paceStream(offset-start,opts.signal);
        const bytes=await __requestRangeFromHost(clean,start,offset-start,opts);
        if (bytes.byteLength!==offset-start) throw Error('Incomplete texture.');
        for (let i=tail;i<mips.length;i++) {
          const at=mips[i].offset-start;
          levels[i]=bytes.subarray(at,at+mips[i].length);
        }
      }
      for (let i=mips.length-1;i>=0;i--) {
        const mip=mips[i];
        if (i<tail) {
          const data=new Uint8Array(mip.length);
          let at=0;
          for await (const part of __streamAsset(clean,{...mip,signal:opts.signal,priority:opts.priority,revision:opts.revision,readAhead:true})) {
            if (released || device.contextLost) throw Error('Texture upload stopped.');
            data.set(part,at);
            at+=part.length;
          }
          if (at!==mip.length) throw Error('Incomplete texture.');
          levels[i]=data;
        }
        if (released || device.contextLost || opts.signal?.aborted) throw Error('Texture upload stopped.');
        // Only allocate a small preview if requested. Its mip data is shared
        // with the final texture. Callers swap the material after await.
        if (i && !preview && typeof opts.onPreview==='function' &&
            (!gpu || !(mip.w%4 || mip.h%4)) && (Math.max(mip.w,mip.h)>=128 || i===1)) {
          preview=create(i);
          opts.onPreview({texture:preview,width:mip.w,height:mip.h,dispose});
          // Give the preview a chance to present before the next upload.
          await new Promise(resolve=>setTimeout(resolve,0));
          if (released || device.contextLost || opts.signal?.aborted) throw Error('Texture upload stopped.');
        }
      }
      texture=create(0);
      preview?.destroy();
      preview=null;
      __recordTextureReduction(mips[0].offset-128);
      return {texture,width:mips[0].w,height:mips[0].h,gpuBytes:offset-mips[0].offset,dispose};
    } catch (err) { dispose(); throw err; }
  }
  const __ddsDisposers = new Set();
  function __stopLargeGameWork() {
    for (const group of [__assetJobs,__largeTasks,__lodControllers,__ddsDisposers]) {
      for (const dispose of group) { try { dispose(); } catch {} }
      group.clear();
    }
  }
`;
