// Runtime-only texture choices. Raw bytes, object URLs and saved assets remain exact.
export const TEXTURE_LIMITS = String.raw`
  let __textureMode='auto';
  function __setTextureQuality(mode) {
    if (!['auto','performance','balanced','high','ultra','original'].includes(mode))
      throw Error('Unknown texture quality.');
    __textureMode=mode;
  }
  const __automaticEdge=__lowMemory ? 1024 : __assetRam>=8 ? 4096 : 2048;
  function __fixedTextureSize(opts) {
    return opts.maxSize!=null || opts.original===true;
  }
  function __textureLimit(opts) {
    if (opts?.original===true) return 8192;
    if (opts?.maxSize!=null) {
      if (!Number.isInteger(opts.maxSize) || opts.maxSize<1) throw Error('Choose a positive texture size.');
      return Math.min(8192,opts.maxSize);
    }
    if (__textureMode==='original' || __textureMode==='ultra') return 8192;
    if (__textureMode==='high') return 4096;
    if (__textureMode==='balanced') return 2048;
    if (__textureMode==='performance' || __underPressure) return 1024;
    const policyLimit=__policy?.recommendedMaxTextureSize;
    return policyLimit>0 ? Math.min(policyLimit,__automaticEdge) : __automaticEdge;
  }
`;

// A world can forecast image residency with a custom byte loader. These
// calculations need neither the PlayCanvas texture registry nor a decoder.
export const TEXTURE_SIZING = String.raw`
  function __fitTexture(w,h,limit) {
    if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w<1 || h<1 ||
        w>8192 || h>8192 || Math.max(w,h)<=limit) return null;
    const scale=limit/Math.max(w,h);
    return {resizeWidth:Math.max(1,Math.round(w*scale)),resizeHeight:Math.max(1,Math.round(h*scale)),resizeQuality:'high'};
  }
  function __sameTextureSize(edge,a,b){
    return !edge || a===b || (a>=edge && b>=edge);
  }
`;

export const TEXTURE_POLICY = String.raw`
  let __optimizedTextures=0, __avoidedTextureBytes=0;
  let __textureReportTimer=null;
  function __cancelTextureReport(){
    if (__textureReportTimer!==null) clearTimeout(__textureReportTimer);
    __textureReportTimer=null;
  }
  __assetJobs.add(__cancelTextureReport);
  function __recordTextureReduction(bytes) {
    if (bytes<=0 || !Number.isFinite(bytes)) return;
    __optimizedTextures++;
    __avoidedTextureBytes+=bytes;
    // Static scenes might never start a telemetry loop.
    if (__assetReports && __textureReportTimer===null && typeof window.__STUDYVERSE_REPORT_DIAGNOSTIC__==='function') {
      __textureReportTimer=setTimeout(()=>{
        __textureReportTimer=null;
        if (!__assetDisposed) __emitAssetDiagnostic('unknown_error','decode','info');
      },1100);
    }
  }

`;

// Both external images and GLB materials use these decoders.
export const IMAGE_RUNTIME = String.raw`
  // PlayCanvas selects ImageBitmap or an image element for this device.
  // Only oversized sources need preprocessing before native texture upload.
  const __bitmapOptions={premultiplyAlpha:'none',colorSpaceConversion:'none'};
  function __nativeImageAvailable(device){
    return device.supportsImageBitmap ? typeof createImageBitmap==='function' : typeof Image==='function';
  }
  function __releasePixels(sources,pixels,owner){
    const last=--pixels.refs===0;
    if ((last || (owner && pixels.pending===owner)) && sources && sources.get(pixels.key)===pixels)
      sources.delete(pixels.key);
    if (last) {
      pixels.image?.close?.();
      pixels.image=null;
    }
  }
  // The decoder lane owns a temporary reference. Unsupported browser
  // sources fall back to verified compressed data, never a reduced image.
  async function __resizeOriginal(app,image,limit,signal){
    const fit=__fitTexture(image.width,image.height,limit);
    if (!fit) return;
    let resized;
    try {
      resized=await __resizePixels(image,fit,__canUseBitmap(__imageParser(app)));
    } catch (_e) { return; }
    if (resized.width!==fit.resizeWidth || resized.height!==fit.resizeHeight || signal.aborted) {
      resized.close?.();
      return;
    }
    __recordTextureReduction((image.width*image.height-resized.width*resized.height)*4);
    return resized;
  }
  function __canUseBitmap(parser){
    return typeof createImageBitmap==='function' && parser?.device?.supportsImageBitmap!==false;
  }
  // Keep only the sized source for restore. Devices with an image element
  // decoder use a temporary canvas instead of an ImageBitmap.
  function __resizePixels(image,size,canBitmap){
    if (canBitmap) return createImageBitmap(image,{...__bitmapOptions,...size});
    if (typeof document==='undefined') throw Error('This device needs an image within the selected texture limit.');
    const source=document.createElement('canvas');
    source.width=size.resizeWidth;
    source.height=size.resizeHeight;
    const context=source.getContext('2d');
    if (!context) throw Error('This device needs an image within the selected texture limit.');
    context.imageSmoothingQuality='high';
    context.drawImage(image,0,0,source.width,source.height);
    return source;
  }

  async function __decodeBitmap(bytes,type,meta,limit,signal,parser,asset){
    const canBitmap=__canUseBitmap(parser);
    let w=meta.width, h=meta.height;
    const resize=meta.exif ? null : __fitTexture(w,h,limit);
    let bitmap;
    try {
      // PlayCanvas decodes full-size pixels with straight alpha and no
      // color conversion. Provide only brokered contents, never a network URL.
      if (resize && canBitmap) {
        try {
          bitmap=await createImageBitmap(new Blob([bytes],{type}),{...__bitmapOptions,...resize});
        } catch (error) {
          if (!parser?.load) throw error;
          __checkAssetWork(signal);
        }
      }
      if (!bitmap && parser?.load) {
        asset.file.contents=bytes;
        try {
          bitmap=await new Promise((resolve,reject)=>parser.load(
            {load:asset.file.url,original:asset.file.filename},
            (error,image)=>error ? reject(error) : resolve(image),asset));
        } finally {asset.file.contents=null;}
      } else if (!bitmap) {
        if (!canBitmap) throw Error('This device needs an image within the selected texture limit.');
        bitmap=await createImageBitmap(new Blob([bytes],{type}),__bitmapOptions);
      }
      __checkAssetWork(signal);
      if (!resize || bitmap.width>limit || bitmap.height>limit) {
        w=bitmap.width;h=bitmap.height;
        const fallback=__fitTexture(w,h,limit);
        if (fallback) {
          const original=bitmap;
          bitmap=await __resizePixels(original,fallback,canBitmap);
          original.close?.();
          __checkAssetWork(signal);
        }
      }
      if (bitmap.width>limit || bitmap.height>limit) throw Error('The browser could not resize this texture.');
      if (!meta.width || !meta.height) __textureSizes.set(meta,Math.max(w,h));
      __recordTextureReduction((w*h-bitmap.width*bitmap.height)*4);
      return bitmap;
    } catch (error) {bitmap?.close?.();throw error;}
  }

  function __imageParser(app){
    return __nativeImageAvailable(app.graphicsDevice) ? app.assets.loader.getHandler('texture')?.imgParser : null;
  }
  function __openTexture(registry,asset,bitmap){
    const texture=registry.loader.getHandler('texture').open(asset.file.filename,bitmap,asset);
    if (!texture) throw Error('Texture loading stopped.');
    return texture;
  }
`;

// DDS, standalone images and embedded model textures publish through the same registry.
export const TEXTURE_REGISTRY = String.raw`
  const __textureSizes=new WeakMap();
  function __publishTexture(registry,asset,texture){
    asset.resource=texture;
    asset.loaded=true;
    if (!asset.registry) registry.add(asset);
    registry.fire('load',asset);
    registry.fire('load:'+asset.id,asset);
    registry.fire('load:url:'+asset.file.url,asset);
    asset.fire('load',asset);
    if (texture!==asset.resource) throw Error('Texture was unloaded.');
  }
`;

export const RASTER_RUNTIME = String.raw`
  function __sourceKey(path,opts,size){
    return JSON.stringify([path,__assetRevision(opts),size]);
  }
  async function __loadRasterSource(app,clean,opts,entry,selectLimit,sources,edge) {
    const meta=__assetManifest.get(clean);
    const type=meta.mimeType || meta.mediaType;
    if (!entry.native && typeof createImageBitmap!=='function' &&
        (!__imageParser(app)?.load || (typeof document==='undefined' && __fitTexture(meta.width,meta.height,entry.limit))))
      throw Error('This device needs an image within the selected texture limit.');
    // Color space and mip selection affect the native texture, not the source size.
    function select(){
      if (!entry.pixels.fixedUsers) {
        const next=Math.min(__textureLimit(),app.graphicsDevice.maxTextureSize);
        if (next<entry.limit || (next>entry.limit && !__isBackground(opts))) selectLimit(next);
      }
      if (entry.redirect) return false;
      __checkAssetWork(opts.signal);
      return true;
    }
    // Let a same-turn batch register the original even when it lists a
    // smaller variant first. Wait outside both the read and decoder lanes.
    const original=sources && edge>entry.limit && __sourceKey(clean,opts,edge);
    if (original && !sources.has(original)) {
      await Promise.resolve();
      __checkAssetWork(opts.signal);
    }
    const donor=original && sources.get(original);
    if (donor && donor!==entry.pixels) {
      donor.refs++;
      try {
        // Pin the restore pixels independently of the native texture. The
        // original may fail, unload or move to a smaller size while pending.
        if (donor.pending) {
          try { await __borrowBitmap(donor,opts.signal,opts); }
          catch (_e) { /* Retry from verified bytes below. */ }
          __checkAssetWork(opts.signal);
        }
        const image=donor.image;
        if (!donor.pending && image && Math.max(image.width,image.height)===edge) {
          const result=await __queueBitmap(opts,()=>{
            if (select()) return __resizeOriginal(app,image,entry.limit,opts.signal);
          });
          if (result || entry.redirect) return result;
        }
      } finally { __releasePixels(sources,donor); }
      __checkAssetWork(opts.signal);
    }
    return __queueBitmapRead(opts,async()=>{
      const bytes=await __readAssetBuffer(clean,{...opts,cache:false},true);
      return __queueBitmap(opts,()=>{
        if (!select()) return;
        return entry.native ? __loadNativeSource(app.assets,entry.asset,bytes,entry)
          : __decodeBitmap(bytes,type,meta,entry.limit,opts.signal,__imageParser(app),entry.asset);
      });
    },meta.byteLength);
  }

  // Keep the first registry load alive only until its source is available.
  // Handles for different color spaces and samplers own independent textures.
  function __borrowBitmap(pixels,signal,opts){
    const owner=pixels.pending;
    if (!owner) return Promise.resolve(pixels.image);
    __promote(owner.controller,opts);
    owner.users++;
    let held=true;
    function release(){
      if (!held) return;
      held=false;
      signal.removeEventListener('abort',release);
      __releaseTextureUser(owner);
    }
    signal.addEventListener('abort',release,{once:true});
    return owner.ready.then(()=>pixels.image).finally(release);
  }
`;

export const KTX_RUNTIME = String.raw`
  function __ktxEdge(device,meta,cap,opts,budget) {
    const layout=__ktxLayout(device,meta,cap,opts.srgb!==false,opts.mipmaps!==false);
    if (!layout && meta.ktx2 && meta.width && meta.height)
      throw Error('Provide KTX2 mip levels for this texture size.');
    if (meta.byteLength+(layout?.gpuBytes ?? 0)>budget)
      throw Error('Choose a smaller texture level for this device.');
    return layout?.edge ?? cap;
  }
  function __openKtx(app,pc,clean,entry,source,opts,moveTexture) {
    return __queueBasis(opts,async()=>{
      // A queued job owns no bytes yet. Follow a lower automatic ceiling
      // without increasing the planned reservation or moving a fixed size.
      const device=app.graphicsDevice;
      const cap=Math.min(__textureLimit(),device.maxTextureSize);
      if (!entry.fixedUsers && cap<entry.limit) {
        const edge=__ktxEdge(device,source.meta,cap,opts,source.budget);
        moveTexture(edge,edge,false);
        if (entry.redirect) return;
      }
      const bytes=await __readAssetBuffer(clean,{...opts,cache:false},true);
      __checkAssetWork(opts.signal);
      return source.basis(pc,device,bytes,entry.limit,opts,source.budget);
    });
  }
`;

export const TEXTURE_RUNTIME = String.raw`
  const __textureOwners=new WeakMap();
  function __releaseTextureUser(entry){
    if (--entry.users===0 && !entry.decoding) entry.dispose();
  }
  function __registerTexture(app,clean,url,dds,opts,limit,edge,base){
    const state=__engineFor(app), {pc}=state, registry=app.assets;
    // A secondary variant opens the same decoded image through
    // TextureHandler. A private texture never shares an editable source.
    const sources=!dds && opts.shared!==false && (state.sources ??= new Map());
    const key=sources && __sourceKey(clean,opts,edge ? Math.min(edge,limit) : limit);
    const shared=sources && sources.get(key);
    function useNative(cap){
      return (edge ? edge<=cap : cap>=8192) && __nativeImageAvailable(app.graphicsDevice);
    }
    const native=dds ? dds.native : !shared && useNative(limit);
    const mipmaps=opts.mipmaps!==false;
    const data=dds ? {} : {srgb:opts.srgb!==false,mipmaps,minfilter:mipmaps ? 'linear_mip_linear' : 'linear'};
    const asset=new pc.Asset('texture','texture',{url,filename:clean},data);
    const controller=new AbortController();
    __trackPriority(controller,opts);
    // Keep the registry URL stable, but isolate a retried native decode
    // from a retired asset still finishing in the PlayCanvas loader.
    if (native) asset.file.hash=String(asset.id);
    const entry={asset,limit,native,controller,users:0,closed:false,dispose,ready:null};
    const pixels=entry.pixels=dds ? null : shared || {refs:0,fixedUsers:0,pending:entry,image:null,key};
    if (!pixels) entry.fixedUsers=0;
    else {
      if (shared && pixels.pending) {
        entry.primary=pixels.pending.controller;
        (pixels.samplers ??= new Set()).add(moveTexture);
      }
      pixels.refs++;
      if (sources && !shared) sources.set(key,pixels);
    }
    // Native unload fires before PlayCanvas destroys the resource. Retire
    // this identity immediately, even if callers still hold old handles.
    function retire(){
      if (entry.closed) return;
      entry.closed=true;
      __textureOwners.delete(asset);
      if (asset.resource) __textureOwners.set(asset.resource,null);
      state.disposers.delete(dispose);
      asset.off('remove',dispose);
      asset.off('unload',retire);
      controller.abort();
      if (pixels) {
        pixels.samplers?.delete(moveTexture);
        __releasePixels(sources,pixels,entry);
      }
      registry.remove(asset);
    }
    function dispose(){
      if (entry.closed) return;
      try {asset.unload();} finally {retire();}
    }
    asset.once('unload',retire);
    asset.once('remove',dispose);
    __textureOwners.set(asset,entry);
    state.disposers.add(dispose);
    const signal=controller.signal;
    // Retain native pixels for device restoration until final unload.
    function captureSource(){
      const image=asset.resource?.getSource();
      if (entry.closed) image?.close?.();
      else pixels.image=image;
    }
    if (native && !dds) asset.once('load',captureSource);
    function selectLimit(next){
      if (edge && __sameTextureSize(edge,entry.limit,next)) return;
      const size=edge ? Math.min(edge,next) : next;
      const key=sources && __sourceKey(clean,opts,size);
      const redirect=sources && sources.has(key);
      if (sources && !redirect) {
        sources.delete(pixels.key);
        sources.set(key,pixels);
        pixels.key=key;
      }
      // Move only pending registry entries. Each sampler keeps its own
      // asset and settings, while all follow one source and explicit cap.
      if (pixels.samplers) for (const move of pixels.samplers) move(next,size,redirect);
      moveTexture(next,size,redirect);
    }
    function moveTexture(next,size,redirect){
      if (entry.closed) return;
      const target=edge ? base+'/'+size : base;
      if (redirect || (target!==asset.file.url && registry.getByUrl(target))) {
        entry.redirect=next;
        dispose();
        return;
      }
      entry.limit=next;
      const wasNative=entry.native;
      entry.native=!!pixels && !shared && useNative(next);
      if (entry.native && !wasNative) {
        asset.file.hash=String(asset.id);
        asset.once('load',captureSource);
      } else if (wasNative && !entry.native) asset.off('load',captureSource);
      if (target===asset.file.url) return;
      // PlayCanvas indexes by URL on add/remove. Move only the unstarted
      // placeholder. No resource, loader cache or unload event exists yet.
      asset.off('remove',dispose);
      registry.remove(asset);
      if (entry.closed) return;
      asset.file.url=target;
      asset.once('remove',dispose);
      registry.add(asset);
    }
    // Only a live explicit request holds the pending DDS at its current
    // size. Reuse the same registry move and redirect as raster textures.
    function selectLevel(mips,first,probe=false){
      if (!entry.users || entry.fixedUsers || opts.onPreview) return first;
      const limit=__textureLimit();
      if (limit>=entry.limit) return first;
      const index=__ddsFirstLevel(app.graphicsDevice,mips,limit,false);
      if (index<=first) return first;
      if (probe) return index;
      const size=Math.max(mips[index].w,mips[index].h);
      moveTexture(size,size,false);
      return entry.redirect ? -1 : index;
    }
    const source=shared ? __borrowBitmap(pixels,signal,opts) :
      dds?.basis ? __openKtx(app,pc,clean,entry,dds,{...opts,signal},moveTexture) :
      dds ? __openDds(app,clean,{...opts,signal},dds,base,selectLevel) :
      __loadRasterSource(app,clean,{...opts,signal},entry,selectLimit,sources,edge);
    function published(texture,bytes){
      if (entry.primary) entry.primary=null;
      if (pixels && !shared) {
        pixels.pending=null;
        pixels.samplers=null;
        // Unknown dimensions become a measured size after the first decode.
        const actual=Math.max(texture.width,texture.height);
        if (sources && !edge && actual!==entry.limit) {
          const measured=__sourceKey(clean,opts,actual);
          if (!sources.has(measured)) {
            sources.delete(pixels.key);
            sources.set(measured,pixels);
            pixels.key=measured;
          }
        }
      }
      __textureOwners.set(texture,entry);
      return bytes;
    }
    entry.ready=source.then(result=>{
      if (entry.redirect) return;
      // Do not capture the DDS selection in the registry callbacks. A full
      // source can be much larger than the selected texture's backing store.
      if (result===asset) {
        const texture=asset.resource;
        if (entry.closed || !texture || texture.width>entry.limit || texture.height>entry.limit)
          throw Error('Unsupported texture dimensions.');
        if (!edge) __textureSizes.set(__assetManifest.get(clean),Math.max(texture.width,texture.height));
        return published(texture,texture.gpuSize);
      }
      if (dds && result?.contents) {
        __checkAssetWork(signal);
        return __loadNativeSource(registry,asset,result.contents,entry).then(()=>{
          const texture=asset.resource;
          if (entry.closed || !texture || texture.width!==result.width ||
              texture.height!==result.height || texture.format!==result.format)
            throw Error('Unsupported DDS texture.');
          return published(texture,result.gpuBytes);
        });
      }
      if (entry.closed || !result) {
        if (dds) result?.texture?.destroy();
        else if (!shared) result?.close?.();
        throw Error('Texture was unloaded.');
      }
      if (!dds && !shared) pixels.image=result;
      __checkAssetWork(signal);
      const texture=dds ? result.texture : __openTexture(registry,asset,result);
      __publishTexture(registry,asset,texture);
      return published(texture,dds ? result.gpuBytes : texture.gpuSize);
    }).catch(error=>{dispose();throw error;});
    try {registry.add(asset);}
    catch (error) {dispose();entry.ready.catch(()=>{});throw error;}
    return entry;
  }

  function __textureBase(clean,revision,compressed,opts) {
    const variant=compressed ? [opts?.mipmaps!==false] : [opts?.srgb!==false,opts?.mipmaps!==false];
    if (opts?.shared===false || (compressed && typeof opts?.onPreview==='function')) variant.push(++__privateAssetId);
    return 'studyverse-texture/'+encodeURIComponent(JSON.stringify([clean,revision,variant]));
  }
  // Two limits that select the same source pixels share one registry entry.
  async function __loadTexture(app,path,opts={}) {
    __checkAssetWork(opts.signal);
    __engineFor(app);
    const clean=__normAssetPath(path);
    const meta=__assetManifest.get(clean);
    if (!meta) throw Error('Choose a declared texture.');
    const cap=Math.min(__textureLimit(opts),app.graphicsDevice.maxTextureSize);
    const compressed=/\.dds$/i.test(clean);
    if (/\.ktx2$/i.test(clean)) {
      if (!(cap>=1)) throw Error('Unavailable texture resolution.');
      if (typeof __queueBasis!=='function' || typeof opts.basis!=='function' || (meta.mimeType || meta.mediaType)!=='image/ktx2')
        throw Error('Use the named loadKtx2 SDK import for KTX2 textures.');
      const base=__textureBase(clean,__assetRevision(opts),false,opts);
      const budget=__policy?.workingSetBudgetBytes || 96*1024*1024;
      const edge=__ktxEdge(app.graphicsDevice,meta,cap,opts,budget);
      return __acquireTexture(app,clean,{basis:opts.basis,budget,meta},opts,meta,edge,base);
    }
    if (!compressed && (typeof __loadRasterSource!=='function' || !__rasterTypes.has(meta.mimeType || meta.mediaType)))
      throw Error('Choose a PNG, JPEG, WebP or AVIF texture.');
    if (compressed && typeof __selectDds!=='function') throw Error('Choose a declared DDS texture.');
    // With one level there is no preview pass to isolate. Keep sharing
    // and automatic downscaling available to a general-purpose loader.
    if (compressed && opts.mipmaps===false && opts.onPreview) opts={...opts,onPreview:undefined};
    const base=__textureBase(clean,__assetRevision(opts),compressed,opts);
    // Resolve hard caps independently before joining a shared registry load.
    const dds=compressed ? await __selectDds(app,clean,meta,opts,cap,base) : null;
    if (opts.signal?.aborted) throw Error('Asset request aborted.');
    __checkAssetWork(opts.signal);
    const limit=dds ? dds.edge : cap;
    return __acquireTexture(app,clean,dds,opts,meta,limit,base);
  }
  // Planning can inspect the same registry key without registering a
  // texture, retaining a user or waking any queued decode.
  function __registeredTexture(app,clean,dds,meta,limit,base,opts) {
    const known=dds || (meta.width>0 && meta.height>0);
    const edge=dds ? limit : known ? Math.max(meta.width,meta.height) : __textureSizes.get(meta);
    let entry=known ? null : __textureOwners.get(app.assets.getByUrl(base));
    if (!entry || !__sameTextureSize(edge,entry.limit,limit)) {
      const url=edge ? base+'/'+Math.min(edge,limit) : base;
      entry=(edge && __textureOwners.get(app.assets.getByUrl(url))) ||
        (opts && __registerTexture(app,clean,url,dds,opts,limit,edge,base));
    }
    return entry;
  }
  async function __acquireTexture(app,clean,dds,opts,meta,limit,base) {
    const entry=__registeredTexture(app,clean,dds,meta,limit,base,opts);
    if (entry.users && !entry.asset.loaded) __promote(entry.primary || entry.controller,opts);
    const fixed=__fixedTextureSize(opts) && (entry.pixels || entry);
    if (fixed) fixed.fixedUsers++;
    const unknownSize=!dds && !(meta.width && meta.height) && entry.limit!==limit;
    entry.users++;
    let released=false;
    function dispose(){
      if (released) return;
      released=true;
      if (fixed) fixed.fixedUsers--;
      __releaseTextureUser(entry);
    }
    try {
      const gpuBytes=await __awaitEngineLoad(entry.ready,opts.signal,dispose);
      __checkAssetWork(opts.signal);
      const desired=unknownSize && !fixed ? Math.min(__textureLimit(),app.graphicsDevice.maxTextureSize) : limit;
      if (entry.redirect || (unknownSize && !__sameTextureSize(__textureSizes.get(meta),entry.limit,desired))) {
        dispose();
        if (dds) return __loadTexture(app,clean,opts);
        return __acquireTexture(app,clean,dds,opts,meta,entry.redirect || desired,base);
      }
      const texture=entry.asset.resource;
      if (entry.closed || !texture) throw Error('Texture was unloaded.');
      return {texture,width:texture.width,height:texture.height,gpuBytes,dispose};
    } catch (error) {dispose();throw error;}
  }
`;
