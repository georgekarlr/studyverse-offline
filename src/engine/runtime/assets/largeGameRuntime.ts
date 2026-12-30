// Guest-only helpers. No external URLs, host credentials or file system access.
export const LARGE_GAME_RUNTIME = String.raw`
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
  async function* __streamAsset(path, opts = {}, stop) {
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
        // Quality and live callers can change during the transfer. Decide
        // before spending broker credit or allocating a destination buffer.
        if (stop) {
          if (stop(at-start+bytes.byteLength)) return;
          __checkAssetWork(signal);
        }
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

  // Both full assets and individual mip levels have exact bounds. Keep
  // a single private range as-is and allocate longer buffers on demand.
  async function __collectStream(path,opts,stop) {
    let out,offset=0,stopped=false;
    const received=through=>(stopped=stop(through));
    for await (const part of __streamAsset(path,opts,received)) {
      if (part.length===opts.length) return part;
      out ??= new Uint8Array(opts.length);
      out.set(part,offset);
      offset+=part.length;
    }
    if (stopped) return null;
    __checkAssetWork(opts.signal);
    if (offset!==opts.length) throw Error('Incomplete asset stream.');
    return out;
  }

  // A progressive prefetch and a native decoder share the same full-read
  // transaction. Only the individual chunks occupy host transfer slots.
  function __readLargeAsset(path,size,revision,coalesceKey,opts,consume,stop) {
    if (size>256*__chunkBytes || !__v2RangeSupported)
      return Promise.reject(Error('Large assets require a range-capable source.'));
    const controller=new AbortController(), signal=controller.signal;
    __trackPriority(controller,opts);
    const tx={kind:'stream',path,revision,coalesceKey,callers:[],controller};
    __inflightByKey.set(coalesceKey,tx);
    const result=__attachCallerToTx(tx,opts,consume,stop);
    const stream={signal,revision,length:size,cache:opts?.cache,readAhead:opts?.readAhead,
      get priority(){return tx.background ? 'background' : 'required';}};
    function unneeded(through){
      // Only a sole decoder may shorten a transfer. Progress callbacks may
      // add or cancel readers, so inspect the live callers afterwards.
      if (through && tx.progress) for (const report of tx.progress) report(through,size);
      const shouldStop=tx.callers.length===1 && tx.callers[0].stop;
      if (!shouldStop || !shouldStop(through)) return false;
      if (__inflightByKey.get(coalesceKey)===tx) __inflightByKey.delete(coalesceKey);
      return true;
    }
    __queueLargeRead(stream,()=>{
      stream.readAhead ??= !tx.background;
      return unneeded(0) ? null : __collectStream(path,stream,unneeded);
    }).then(bytes=>__settleTxSuccess(tx,bytes),error=>__settleTxFailure(tx,error));
    return result;
  }

`;

export const LOD_RUNTIME=String.raw`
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

`;

export const DISPOSE_JOBS=String.raw`
  function __stopLargeGameWork() {
    for (const dispose of __assetJobs) { try { dispose(); } catch {} }
    __assetJobs.clear();
  }
`;

// Include the BC mip reader only for projects that declare DDS files.
export const DDS_RUNTIME = String.raw`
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
  // and copy just the selected levels before handing any memory to PlayCanvas.
  function __residentDds(clean,opts) {
    const inline=__inlineAssetStore.get(clean);
    if (inline) return {bytes:inline.bytes,offset:0};
    if (opts.mipmaps!==false && !__isPathProtected(clean)) return;
    const cached=__cachedEncodedEntries.get(clean);
    if (cached?.revision===__assetRevision(opts)) return {bytes:cached.bytes,offset:0};
  }
  function __preferWholeDds(clean,opts) {
    // Inline packages can slice locally. A full-object broker must verify
    // the entire file, subject to the normal transfer limits.
    if (__inlineAssetStore.has(clean)) return false;
    const revision=__assetRevision(opts);
    return !__v2RangeSupported || __cachedEncodedEntries.get(clean)?.revision===revision ||
      __inflightByKey.has(__fullReadKey(clean,'bytes',revision));
  }
  // Only discard levels that cannot fit this request. Automatic quality
  // can still fall again between delivery and the native texture upload.
  async function __readWholeDds(clean,opts,select,stop) {
    let offset=0;
    function extract(bytes) {
      const mip=select(bytes);
      if (opts.mipmaps===false) {
        offset=mip.offset;
        return bytes.slice(offset,offset+mip.length);
      }
      if (mip.offset>128) {
        offset=mip.offset;
        return bytes.slice(offset);
      }
    }
    const bytes=await __requestFromHost(clean,'bytes',{...opts,cache:false,progressive:true},
      select ? extract : true,stop);
    return bytes && {bytes,offset};
  }
  async function __readDdsHeader(pc,clean,meta,opts,limit) {
    const resident=__residentDds(clean,opts);
    if (resident) return {layout:__ddsLayout(pc,resident.bytes,meta,__assetRevision(opts)),whole:null};
    // Unknown dimensions are common in legacy manifests. Even a one-block
    // high BC1 level costs two bytes per pixel along its longest edge.
    const mayCrop=meta.width && meta.height ? Math.max(meta.width,meta.height)>limit :
      limit<8192 && meta.byteLength-128>2*limit && (opts.maxSize!=null || meta.byteLength-128>limit*limit/2);
    let layout;
    function inspect(bytes) {
      return layout ??= __ddsLayout(pc,bytes,meta,__assetRevision(opts));
    }
    const whole=(opts.mipmaps!==false && meta.byteLength<=__chunkBytes && !mayCrop) || __preferWholeDds(clean,opts)
      ? await __readWholeDds(clean,opts,bytes=>{
        const {mips}=inspect(bytes);
        return mips[__ddsIndex(mips,limit)];
      }) : null;
    const header=whole?.bytes || await __requestRangeFromHost(clean,0,128,opts);
    __checkAssetWork(opts.signal);
    return {layout:inspect(header),whole};
  }
  async function __selectDds(app,clean,meta,opts,limit,base) {
    const {pc,loading}=__engineFor(app), device=app.graphicsDevice;
    if (meta.byteLength<128) throw Error('Choose a DDS texture.');
    if (device.contextLost) throw Error('Texture upload stopped.');
    if (!device.extCompressedTextureS3TC) throw Error('This GPU needs a fallback texture.');
    let layout=__ddsLayouts.get(meta), whole;
    // No texture can be resident before the first verified header.
    const reuse=layout?.revision!==undefined && opts.shared!==false && !opts.onPreview;
    if (!layout || layout.revision!==__assetRevision(opts)) {
      // Private and preview variants already have a unique base key.
      const result=await __joinEngineLoad(loading,base+'/'+limit,opts,controller=>
        __readDdsHeader(pc,clean,meta,{...opts,signal:controller.signal},limit));
      __checkAssetWork(opts.signal);
      layout=result.layout;
      whole=result.whole;
    }
    const {mips,format,native}=layout;
    // Recheck after the shared header read. An automatic caller can start
    // at a smaller authored level while another caller still needs the top.
    if (!__fixedTextureSize(opts)) limit=Math.min(limit,__textureLimit());
    const first=__ddsFirstLevel(device,mips,limit,opts.maxSize!=null && !opts.original);
    if (opts.mipmaps===false && opts.shared!==false) layout.singleLevels=true;
    return {mips,first,format,whole,reuse,singleLevels:layout.singleLevels,
      native:native && !first && !opts.onPreview && opts.mipmaps!==false,edge:Math.max(mips[first].w,mips[first].h)};
  }
  function __ddsIndex(mips,limit,hardLimit) {
    let first=mips.findIndex(m=>Math.max(m.w,m.h)<=limit);
    if (first<0) {
      if (hardLimit) throw Error('No texture level fits the requested size.');
      first=mips.length-1;
    }
    return first;
  }
  function __ddsFirstLevel(device,mips,limit,hardLimit) {
    const first=__ddsIndex(mips,limit,hardLimit);
    const {w,h}=mips[first];
    if (Math.max(w,h)>device.maxTextureSize || (w & (w-1)) || (h & (h-1)))
      throw Error('Provide power-of-two mip levels that fit the device.');
    if (device.deviceType==='webgpu' && (w%4 || h%4)) throw Error('Choose a block-aligned fallback texture.');
    return first;
  }

  // The registry key includes the application, revision and sharing policy.
  // Copy only the retained levels. A small texture must neither pin the full
  // donor buffer nor expose mutable source bytes through another handle.
  function __ddsDonor(app,base,mip,format,count) {
    const asset=app.assets.getByUrl(base+'/'+Math.max(mip.w,mip.h));
    const texture=asset?.resource;
    if (asset?.loaded && __textureOwners.has(asset) && texture?.device===app.graphicsDevice &&
        texture.format===format && texture.width===mip.w && texture.height===mip.h &&
        texture.numLevels===count && typeof texture.getSource==='function') return texture;
  }
  function __copyDdsLevels(app,base,mips,first,format,length,allowUpgrade,single=false) {
    // Prefer the largest overlap. An upgrade needs a range source for
    // missing levels, while a downgrade already has everything it needs.
    const end=single ? first+1 : allowUpgrade ? mips.length : first;
    for (let i=0;i<end;i++) {
      if (i===first && !single) continue;
      const texture=__ddsDonor(app,base,mips[i],format,mips.length-i);
      if (!texture) continue;
      if (single) {
        const source=texture.getSource(first-i);
        if (source instanceof Uint8Array && source.byteLength===mips[first].length)
          return {bytes:source.slice()};
        continue;
      }
      const tail=Math.max(i,first), levels=[];
      for (let j=tail;j<mips.length;j++) {
        const source=texture.getSource(j-i);
        if (!(source instanceof Uint8Array) || source.byteLength!==mips[j].length) break;
        levels.push(source);
      }
      if (levels.length!==mips.length-tail) continue;
      const start=mips[tail].offset, bytes=new Uint8Array(length-start);
      for (let k=0;k<levels.length;k++) bytes.set(levels[k],mips[tail+k].offset-start);
      return {tail,bytes};
    }
  }
  function __ddsTexture(pc,device,format,mip,levels) {
    return new pc.Texture(device,{
      width:mip.w,height:mip.h,format,levels,
      mipmaps:levels.length>1,numLevels:levels.length,
      minFilter:levels.length>1 ? pc.FILTER_LINEAR_MIPMAP_LINEAR : pc.FILTER_LINEAR
    });
  }
  // Single-level textures never need a tail or a temporary preview. Use
  // available bytes or a matching live chain before requesting one range.
  async function __openDdsLevel(app,pc,clean,opts,selection,selectLevel,length) {
    const device=app.graphicsDevice, {format,mips}=selection;
    const shared=selection.reuse && __textureBase(clean,__assetRevision(opts),true);
    let first=selection.first, whole=selection.whole;
    while (first>=0) {
      const mip=mips[first];
      let data;
      if (whole?.offset && whole.offset!==mip.offset) whole=null;
      whole ??= __residentDds(clean,opts);
      if (!whole && shared)
        data=__copyDdsLevels(app,shared,mips,first,format,length,false,true)?.bytes;
      if (!data && !whole && __preferWholeDds(clean,opts))
        whole=await __readWholeDds(clean,opts,()=>mip);
      if (!data && !whole) {
        data=await __collectStream(clean,{...mip,signal:opts.signal,priority:opts.priority,
          revision:opts.revision,readAhead:true},through=>{
          if (device.contextLost) throw Error('Texture upload stopped.');
          if (typeof opts.onProgress==='function') opts.onProgress(through,mip.length);
          return selectLevel(mips,first,true)!==first;
        });
      }
      __checkAssetWork(opts.signal);
      if (device.contextLost) throw Error('Texture upload stopped.');
      // A quality drop during the transfer can move the registry key or
      // redirect to an existing texture. Discard only the superseded level.
      const selected=selectLevel(mips,first);
      if (selected!==first) {first=selected;continue;}
      if (whole) data=whole.offset ? whole.bytes : whole.bytes.slice(mip.offset,mip.offset+mip.length);
      if (data?.byteLength!==mip.length) throw Error('Incomplete texture.');
      const texture=__ddsTexture(pc,device,format,mip,[data]);
      __recordTextureReduction(length-128-mip.length);
      return {texture,gpuBytes:mip.length};
    }
  }
  async function __openDds(app,clean,opts,selection,base,selectLevel) {
    const {pc}=__engineFor(app), device=app.graphicsDevice;
    const length=__assetManifest.get(clean).byteLength, {format,mips}=selection;
    if (opts.mipmaps===false) return __openDdsLevel(app,pc,clean,opts,selection,selectLevel,length);
    let first=selection.first;
    let whole=selection.whole || (first && __residentDds(clean,opts));
    const preferWhole=!whole && __preferWholeDds(clean,opts);
    const canStream=!preferWhole && !__inlineAssetStore.has(clean);
    const donor=!whole && selection.reuse && __copyDdsLevels(app,base,mips,first,format,length,canStream);
    let bytes=donor?.bytes, levels;
    // An upgrade from a single level already has the most expensive pixels.
    // Snapshot matching levels before any await. The original handles
    // may be edited or released while we read the missing part of the chain.
    if (!whole && selection.reuse && selection.singleLevels && canStream && donor?.tail!==first) {
      const single=__textureBase(clean,__assetRevision(opts),true,{mipmaps:false});
      const end=donor?.tail ?? mips.length;
      for (let i=first;i<end;i++) {
        const source=__ddsDonor(app,single,mips[i],format,1)?.getSource(0);
        if (source instanceof Uint8Array && source.byteLength===mips[i].length)
          (levels ??= new Array(mips.length-first))[i-first]=source.slice();
      }
    }
    if (!whole && !bytes && !levels && (selection.native || (!first && length<=__chunkBytes) || preferWhole)) {
      // Probe without moving the registry key while the full read is shared.
      // Skip only if the new first level lies beyond the received bytes.
      whole=await __readWholeDds(clean,opts,first && (()=>mips[first]),selection.native && (through=>
        mips[selectLevel(mips,first,true)].offset>through+128));
      if (!whole) {
        first=selectLevel(mips,first);
        if (first<0) return;
      }
    }
    __checkAssetWork(opts.signal);
    if (device.contextLost || (whole && whole.offset+whole.bytes.byteLength!==length)) throw Error('Texture upload stopped.');
    // A quality drop during a full read can still avoid the top-level upload.
    // Keep complete, supported chains on PlayCanvas's own DDS parser.
    if (whole) {
      first=selectLevel(mips,first);
      if (first<0) return;
      const source=whole.bytes;
      if (selection.native && !first) {
        const contents=source.byteOffset===0 && source.buffer.byteLength===source.byteLength
          ? source.buffer : source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength);
        return {contents,format,width:mips[0].w,height:mips[0].h,gpuBytes:length-128};
      }
      const skip=mips[first].offset-whole.offset;
      bytes=!skip ? source : first ? source.slice(skip) : source.subarray(128);
    }
    const resident=donor?.tail ?? (bytes ? first : mips.length);
    levels ??= new Array(mips.length-first);
    function unpack(source,from,end){
      const start=mips[from].offset;
      if (source.byteLength!==(mips[end]?.offset ?? length)-start) throw Error('Incomplete texture.');
      for (let i=from;i<end;i++) {
        const at=mips[i].offset-start;
        levels[i-first]=source.subarray(at,at+mips[i].length);
      }
    }
    const previews=typeof opts.onPreview==='function', gpu=device.deviceType==='webgpu';
    let preview,released=false;
    function dispose() {
      if (released) return;
      released=true;
      preview?.destroy();
    }
    function create(index) {
      const chain=index===first ? levels : levels.slice(index-first);
      return __ddsTexture(pc,device,format,mips[index],chain);
    }
    if (previews) opts.signal.addEventListener('abort',dispose,{once:true});
    try {
      if (bytes) unpack(bytes,resident,mips.length);
      let selected=first;
      for (let i=(previews ? mips.length : resident)-1;i>=selected;i--) {
        const mip=mips[i];
        if (!levels[i-first]) {
          selected=selectLevel(mips,selected);
          if (selected<0) return;
          if (i<selected) break;
          if (mip.length<=__chunkBytes) {
            // Pack adjacent small levels in one range without reading
            // across a level supplied by an existing PlayCanvas texture.
            const end=mip.offset+mip.length;
            let from=i;
            while (from>selected && !levels[from-first-1] && end-mips[from-1].offset<=__chunkBytes) from--;
            const start=mips[from].offset, count=end-start;
            await __paceStream(count,opts.signal);
            unpack(await __requestRangeFromHost(clean,start,count,opts),from,i+1);
            if (!previews) i=from;
          } else {
            const data=await __collectStream(clean,{...mip,signal:opts.signal,priority:opts.priority,
              revision:opts.revision,readAhead:true},()=>{
              if (released || device.contextLost) throw Error('Texture upload stopped.');
              selected=selectLevel(mips,selected);
              return selected<0 || i<selected;
            });
            if (selected<0) return;
            if (i<selected) break;
            levels[i-first]=data;
          }
        }
        if (released || device.contextLost || opts.signal.aborted) throw Error('Texture upload stopped.');
        if (previews && i>first && !preview &&
            (!gpu || !(mip.w%4 || mip.h%4)) && (Math.max(mip.w,mip.h)>=128 || i===first+1)) {
          preview=create(i);
          opts.onPreview({texture:preview,width:mip.w,height:mip.h,dispose});
          await new Promise(resolve=>setTimeout(resolve,0));
          if (released || device.contextLost || opts.signal.aborted) throw Error('Texture upload stopped.');
        }
      }
      if (device.contextLost || opts.signal.aborted) throw Error('Texture upload stopped.');
      if (!whole) selected=selectLevel(mips,selected);
      if (selected<0) return;
      const texture=create(selected);
      __recordTextureReduction(mips[selected].offset-128);
      return {texture,gpuBytes:length-mips[selected].offset};
    } finally {
      if (previews) {
        opts.signal.removeEventListener('abort',dispose);
        dispose();
      }
    }
  }
`;
