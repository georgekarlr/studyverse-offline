// Guest-only helpers. No external URLs, host credentials or file system access.
export const LARGE_GAME_RUNTIME = String.raw`
  const __chunkBytes = 1024 * 1024;
  // Leave headroom for simultaneous scene and UI reads under the managed
  // host's refillable 32 MiB/s allowance. Never bypass the host ledger.
  let __streamCredit = 128 * __chunkBytes, __streamAt = performance.now();
  function __takeStreamCredit(length) {
    const now=performance.now();
    __streamCredit=Math.min(128*__chunkBytes,__streamCredit+Math.max(0,now-__streamAt)*30*__chunkBytes/1000);
    __streamAt=now;
    if (__streamCredit<length) return false;
    __streamCredit-=length;
    return true;
  }
  async function __paceStream(length, signal) {
    while (true) {
      __checkAssetWork(signal);
      if (__takeStreamCredit(length)) return;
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
    __trackPriority(controller,opts);
    const cancel=()=>controller.abort();
    opts.signal?.addEventListener('abort',cancel,{once:true});
    function read(at,pace) {
      return __requestRangeFromHost(clean,at,Math.min(__chunkBytes,end-at),{
        signal,priority:pace==='ahead' ? 'background' : opts.priority,revision:opts.revision,cache:opts.cache
      },pace);
    }
    let ahead=null;
    try {
      for (let at=start;at<end;at+=__chunkBytes) {
        __checkAssetWork(signal);
        const bytes=await (ahead || read(at,'stream'));
        ahead=null;
        __checkAssetWork(signal);
        const next=at+__chunkBytes;
        // A speculative read must start now or wait for actual demand. Never
        // leave a credit timer that can issue a new request during a pause.
        if (opts.readAhead===true && next<end && !__backgroundBlocked() && !__smallWorkingSet() &&
            __pendingAssetRequests.size<2 && !__queuedAssetRequests.length) {
          ahead=read(next,'ahead');
          ahead?.catch(()=>{});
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
      const data=await __requestRangeFromHost(clean,start,end-start,opts,'stream');
      __checkAssetWork(opts.signal);
      // The broker already returns a private, exactly sized buffer. Split
      // only a combined response, keeping overlapping ranges independent.
      if (j===i+1) {
        result[plan[i++].i]=data;
        continue;
      }
      for (;i<j;i++) {
        const r=plan[i];
        result[r.i]=data.slice(r.offset-start,r.end-start);
      }
    }
    return result;
  }

  // A progressive prefetch and a native decoder share the same full-read
  // transaction. Only the individual chunks occupy host transfer slots.
  function __readLargeAsset(path,size,revision,coalesceKey,opts,consume) {
    if (size>256*__chunkBytes || !__v2RangeSupported)
      return Promise.reject(Error('Large assets require a range-capable source.'));
    const controller=new AbortController(), signal=controller.signal;
    __trackPriority(controller,opts);
    const tx={kind:'stream',path,revision,coalesceKey,callers:[],controller};
    __inflightByKey.set(coalesceKey,tx);
    const result=__attachCallerToTx(tx,opts,consume);
    const stream={signal,revision,cache:opts?.cache,readAhead:opts?.readAhead,
      get priority(){return tx.background ? 'background' : 'required';}};
    __queueLargeRead(stream,async()=>{
      const out=new Uint8Array(size);
      let offset=0;
      stream.readAhead ??= !tx.background;
      for await (const part of __streamAsset(path,stream)) {
        out.set(part,offset);
        offset+=part.length;
        // A callback may cancel itself or another reader during iteration.
        if (tx.progress) for (const report of tx.progress) report(offset,size);
      }
      __checkAssetWork(signal);
      if (offset!==size) throw Error('Incomplete asset stream.');
      return out;
    }).then(bytes=>__settleTxSuccess(tx,bytes),error=>__settleTxFailure(tx,error));
    return result;
  }

  // Levels are ordered nearest first. The renderer owns its meshes and supplies
  // a disposal hook. Retain the current model until the replacement is ready.
  function __createLod(levels, options) {
    const engine=options?.app ? __engineFor(options.app) : null;
    if (__assetDisposed || !Array.isArray(levels) || !levels.length || levels.length > 16)
      throw Error('Provide one to sixteen LOD levels.');
    if (!engine && (typeof options?.load !== 'function' || typeof options?.unload !== 'function' ||
        typeof options?.show !== 'function')) throw Error('Provide LOD levels and load, show and unload callbacks.');
    const targets=new Set();
    const entries = levels.map((l,i) => {
      if (!Number.isFinite(l.distance) || (i ? l.distance <= levels[i-1].distance : l.distance !== 0))
        throw Error('Use ascending LOD distances starting at zero.');
      if (engine) {
        const target=l.mesh || l.entity, key=l.mesh ? 'visible' : 'enabled';
        const Type=l.mesh ? engine.pc.MeshInstance : engine.pc.Entity;
        if (!Type || !(target instanceof Type) || targets.has(target) || (l.mesh && l.entity))
          throw Error('Provide a distinct PlayCanvas mesh instance or entity per level.');
        targets.add(target);
        return {target,key,original:target[key],distance:l.distance};
      }
      const path = __normAssetPath(l.path);
      if (!__assetManifest.has(path)) throw Error('Missing LOD asset.');
      return {path,distance:l.distance};
    });
    const disposers=engine ? engine.disposers : __assetJobs;
    let active = -1, current, ready, pending, disposed = false;
    function drop(index, value) {
      if (index < 0) return;
      try { options.unload(value); } finally { __studyVerseAssetsApi.release(entries[index].path); }
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      disposers.delete(dispose);
      if (engine) {
        for (const e of entries) e.target[e.key]=e.original;
        return;
      }
      pending?.controller.abort();
      pending = null;
      const old = current;
      ready = current = null;
      drop(active, old);
    }
    disposers.add(dispose);
    function update(distance, tier = 'auto') {
      if (disposed || !Number.isFinite(distance) || distance < 0) return Promise.reject(Error('Invalid LOD update.'));
      // Auto follows live graphics choices on the next camera update. Explicit
      // tiers keep their authored thresholds, including the existing deadband.
      const profile=tier==='auto' && engine?.profile?.();
      if (tier==='auto' && !profile) {
        const cap=__textureLimit();
        tier=__smallWorkingSet() || cap<=1024 ? 'low' : cap<=2048 ? 'medium' : 'high';
      }
      const d = distance * (profile ? profile.lodScale : tier === 'low' ? 2 : tier === 'medium' ? 1.4 : 1);
      let next = pending?.index ?? Math.max(0, active);
      const margin = pending || active >= 0 ? 0.08 : 0;
      while (next + 1 < entries.length && d >= entries[next+1].distance * (1 + margin)) next++;
      while (next && d < entries[next].distance * (1 - margin)) next--;
      // Resident levels switch synchronously with no promises or per-frame
      // allocations. Only the outgoing and incoming levels change after setup.
      if (engine) {
        if (active!==next) {
          if (active<0) {
            for (let i=0;i<entries.length;i++) entries[i].target[entries[i].key]=i===next;
          } else {
            entries[active].target[entries[active].key]=false;
            entries[next].target[entries[next].key]=true;
          }
          active=next;
        }
        return entries[active].target;
      }
      if (pending) {
        if (pending.index === next) return pending.promise;
        pending.controller.abort();
        pending = null;
      }
      // Reuse the successful load across camera updates and cancelled switches.
      if (active === next) return ready;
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
        ready = job.promise;
        try { drop(previous,old); }
        catch (error) {
          // The replacement is visible even if cleanup of the old level failed.
          if (!disposed && ready === job.promise) ready = Promise.resolve(value);
          throw error;
        }
        return value;
      }).catch(err => { if (!job.controller.signal.aborted) throw err; })
        .finally(() => { if (pending === job) pending = null; });
      return job.promise;
    }
    return Object.freeze({update, dispose});
  }

  // Read only selected BC levels. PlayCanvas owns upload, sampling and context restoration.
  // Preflight and upload share one table of authored levels. A speculative
  // table has no revision and can never bypass the header check on first use.
  const __ddsLayouts=new WeakMap();
  function __ddsLevels(pc,meta,w,h,count,cc) {
    const cached=__ddsLayouts.get(meta);
    if (cached && cached.cc===cc && cached.mips.length===count &&
        cached.mips[0].w===w && cached.mips[0].h===h) return cached;
    const format=cc===0x31545844 ? pc.PIXELFORMAT_DXT1 :
      cc===0x33545844 ? pc.PIXELFORMAT_DXT3 : cc===0x35545844 ? pc.PIXELFORMAT_DXT5 : 0;
    if (!format || !w || !h || w>8192 || h>8192 ||
        count>1+Math.floor(Math.log2(Math.max(w,h)))) throw Error('Use a flat DXT1, DXT3 or DXT5 texture.');
    const mips=[];
    let offset=128;
    for (let i=0;i<count;i++) {
      const length=pc.TextureUtils.calcLevelGpuSize(w,h,1,format);
      mips.push({offset,length,w,h});
      offset+=length;
      w=Math.max(1,w>>1);
      h=Math.max(1,h>>1);
    }
    if (offset!==meta.byteLength) throw Error('Incomplete texture.');
    const layout={format,mips,cc};
    __ddsLayouts.set(meta,layout);
    return layout;
  }
  function __ddsLayout(pc,header,meta,revision) {
    const v=new DataView(header.buffer,header.byteOffset,128);
    const word=n=>v.getUint32(n,true);
    if (word(0)!==0x20534444 || word(4)!==124 || word(76)!==32 || !(word(80)&4) ||
        word(112) || word(24)>1) throw Error('Use a flat DXT1, DXT3 or DXT5 texture.');
    const w=word(16), h=word(12), count=Math.max(1,word(28));
    const layout=__ddsLevels(pc,meta,w,h,count,word(84));
    layout.native=word(80)===4 && layout.format!==pc.PIXELFORMAT_DXT3 &&
      (count===1 || count===1+Math.log2(Math.max(w,h)));
    layout.revision=revision;
    return layout;
  }

  // These buffers remain owned by the cache. Read their headers directly
  // and copy just the selected tail before handing any memory to PlayCanvas.
  function __residentDds(clean,opts) {
    const inline=__inlineAssetStore.get(clean);
    if (inline) return inline.bytes;
    if (!__isPathProtected(clean)) return;
    const cached=__cachedEncodedEntries.get(clean);
    if (cached?.revision===__assetRevision(opts)) return cached.bytes;
  }
  function __preferWholeDds(clean,opts) {
    // Inline packages can slice locally. A full-object broker must verify
    // the entire file, subject to the normal transfer limits.
    if (__inlineAssetStore.has(clean)) return false;
    const revision=__assetRevision(opts);
    return !__v2RangeSupported || __cachedEncodedEntries.get(clean)?.revision===revision ||
      __inflightByKey.has(__fullReadKey(clean,'bytes',revision));
  }
  function __readWholeDds(clean,opts) {
    return __requestFromHost(clean,'bytes',{...opts,cache:false,progressive:true},true);
  }
  async function __readDdsHeader(pc,clean,meta,opts,limit) {
    const resident=__residentDds(clean,opts);
    if (resident) return {layout:__ddsLayout(pc,resident,meta,__assetRevision(opts)),whole:null};
    // Unknown dimensions are common in legacy manifests. Even a one-block
    // high BC1 level costs two bytes per pixel along its longest edge.
    const mayCrop=meta.width && meta.height ? Math.max(meta.width,meta.height)>limit :
      limit<8192 && meta.byteLength-128>2*limit && (opts.maxSize!=null || meta.byteLength-128>limit*limit/2);
    const whole=(meta.byteLength<=__chunkBytes && !mayCrop) || __preferWholeDds(clean,opts)
      ? await __readWholeDds(clean,opts) : null;
    const header=whole || await __requestRangeFromHost(clean,0,128,opts);
    __checkAssetWork(opts.signal);
    return {layout:__ddsLayout(pc,header,meta,__assetRevision(opts)),whole};
  }
  async function __selectDds(app,clean,meta,opts,limit,base) {
    const {pc,loading}=__engineFor(app), device=app.graphicsDevice;
    if (meta.byteLength<128) throw Error('Choose a DDS texture.');
    if (device.contextLost) throw Error('Texture upload stopped.');
    if (!device.extCompressedTextureS3TC) throw Error('This GPU needs a fallback texture.');
    let layout=__ddsLayouts.get(meta), whole;
    if (!layout || layout.revision!==__assetRevision(opts)) {
      // Private and preview variants already have a unique base key.
      const result=await __joinEngineLoad(loading,base+'/'+limit,opts,controller=>
        __readDdsHeader(pc,clean,meta,{...opts,signal:controller.signal},limit));
      __checkAssetWork(opts.signal);
      layout=result.layout;
      whole=result.whole;
    }
    const {mips,format,native}=layout;
    const first=__ddsFirstLevel(device,mips,limit,opts.maxSize!=null && !opts.original);
    return {mips,first,format,whole,native:native && !first && !opts.onPreview,edge:Math.max(mips[first].w,mips[first].h)};
  }
  function __ddsFirstLevel(device,mips,limit,hardLimit) {
    let first=mips.findIndex(m=>Math.max(m.w,m.h)<=limit);
    if (first<0) {
      if (hardLimit) throw Error('No texture level fits the requested size.');
      first=mips.length-1;
    }
    const {w,h}=mips[first];
    if (Math.max(w,h)>device.maxTextureSize || (w & (w-1)) || (h & (h-1)))
      throw Error('Provide power-of-two mip levels that fit the device.');
    if (device.deviceType==='webgpu' && (w%4 || h%4)) throw Error('Choose a block-aligned fallback texture.');
    return first;
  }

  async function __openDds(app,clean,opts,selection) {
    const {pc}=__engineFor(app), device=app.graphicsDevice;
    const meta=__assetManifest.get(clean), {format,first}=selection;
    const whole=selection.whole || (first && __residentDds(clean,opts)) || ((selection.native || (!first && meta.byteLength<=__chunkBytes) || __preferWholeDds(clean,opts))
      ? await __readWholeDds(clean,opts) : null);
    __checkAssetWork(opts.signal);
    if (device.contextLost || (whole && whole.byteLength!==meta.byteLength)) throw Error('Texture upload stopped.');
    const mips=first ? selection.mips.slice(first) : selection.mips;
    // Let AssetRegistry select the native DDS parser for complete chains.
    if (selection.native) {
      const contents=whole.byteOffset===0 && whole.buffer.byteLength===whole.byteLength
        ? whole.buffer : whole.buffer.slice(whole.byteOffset,whole.byteOffset+whole.byteLength);
      return {contents,format,width:mips[0].w,height:mips[0].h,gpuBytes:meta.byteLength-128};
    }
    const gpu=device.deviceType==='webgpu', offset=meta.byteLength;
    const levels=new Array(mips.length);
    let preview,released=false;
    function dispose() {
      if (released) return;
      released=true;
      preview?.destroy();
    }
    function create(first) {
      const chain=first ? levels.slice(first) : levels;
      return new pc.Texture(device,{
        width:mips[first].w,height:mips[first].h,format,levels:chain,
        mipmaps:chain.length>1,numLevels:chain.length,
        minFilter:chain.length>1 ? pc.FILTER_LINEAR_MIPMAP_LINEAR : pc.FILTER_LINEAR
      });
    }
    opts.signal.addEventListener('abort',dispose,{once:true});
    try {
      // A single range can contain the entire small-mip tail. Each level
      // keeps a view into the response instead of another CPU allocation.
      let tail=whole ? 0 : mips.length;
      while (tail && offset-mips[tail-1].offset<=__chunkBytes) tail--;
      if (tail<mips.length) {
        const start=mips[tail].offset;
        // Drop skipped levels even when a prefetch or legacy store supplied
        // the full file. Uncapped textures keep their original zero-copy views.
        if (!whole) await __paceStream(offset-start,opts.signal);
        const bytes=whole ? (first ? whole.slice(start) : whole.subarray(start))
          : await __requestRangeFromHost(clean,start,offset-start,opts);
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
      const texture=create(0);
      __recordTextureReduction(mips[0].offset-128);
      return {texture,width:mips[0].w,height:mips[0].h,gpuBytes:offset-mips[0].offset};
    } finally {
      opts.signal.removeEventListener('abort',dispose);
      dispose();
    }
  }
  function __stopLargeGameWork() {
    for (const dispose of __assetJobs) { try { dispose(); } catch {} }
    __assetJobs.clear();
  }
`;
