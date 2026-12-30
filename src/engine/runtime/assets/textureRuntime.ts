// Runtime-only texture choices. Raw bytes, object URLs and saved assets remain exact.
export const TEXTURE_RUNTIME = String.raw`
  let __textureMode='auto', __optimizedTextures=0, __avoidedTextureBytes=0;
  const __rasterTypes=new Set(['image/jpeg','image/png','image/webp','image/avif']);
  function __setTextureQuality(mode) {
    if (!['auto','performance','balanced','high','ultra','original'].includes(mode))
      throw Error('Unknown texture quality.');
    __textureMode=mode;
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
    const memory=typeof navigator==='object' ? navigator.deviceMemory : null;
    const policyLimit=__policy?.recommendedMaxTextureSize;
    const deviceLimit=memory>0 && memory<=2 ? 1024 : memory>=8 ? 4096 : 2048;
    return policyLimit>0 ? Math.min(policyLimit,deviceLimit) : deviceLimit;
  }
  function __fitTexture(w,h,limit) {
    if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w<1 || h<1 ||
        w>8192 || h>8192 || Math.max(w,h)<=limit) return null;
    const scale=limit/Math.max(w,h);
    return {resizeWidth:Math.max(1,Math.round(w*scale)),resizeHeight:Math.max(1,Math.round(h*scale)),resizeQuality:'high'};
  }
  let __textureReportTimer=null;
  __assetJobs.add(()=>{if (__textureReportTimer!==null) clearTimeout(__textureReportTimer);});
  function __recordTextureReduction(bytes) {
    if (bytes<=0 || !Number.isFinite(bytes)) return;
    __optimizedTextures++;
    __avoidedTextureBytes+=bytes;
    // Static scenes might never start a telemetry loop.
    if (__textureReportTimer===null && typeof window.__STUDYVERSE_REPORT_DIAGNOSTIC__==='function') {
      __textureReportTimer=setTimeout(()=>{
        __textureReportTimer=null;
        if (!__assetDisposed) __emitAssetDiagnostic('unknown_error','decode','info');
      },1100);
    }
  }

  // PlayCanvas selects ImageBitmap or an image element for this device.
  // Only oversized sources need preprocessing before native texture upload.
  const __bitmapOptions={premultiplyAlpha:'none',colorSpaceConversion:'none'};
  function __nativeImageAvailable(device){
    return device.supportsImageBitmap ? typeof createImageBitmap==='function' : typeof Image==='function';
  }
  async function __loadRasterSource(app,clean,opts,entry,selectLimit) {
    const meta=__assetManifest.get(clean);
    const type=meta.mimeType || meta.mediaType;
    if (!__rasterTypes.has(type)) throw Error('Choose a PNG, JPEG, WebP or AVIF texture.');
    if (!entry.native && typeof createImageBitmap!=='function' &&
        (!__imageParser(app)?.load || (typeof document==='undefined' && __fitTexture(meta.width,meta.height,entry.limit))))
      throw Error('This device needs an image within the selected texture limit.');
    return __queueBitmapRead(opts,async()=>{
      const bytes=await __readAssetBuffer(clean,{...opts,cache:false},true);
      // Keep byte admission through decode. A solitary automatic request
      // may shrink while waiting for either transport or the decoder.
      return __queueBitmap(opts,()=>{
        if (entry.users===1 && !entry.joined && opts.maxSize==null && !opts.original) {
          const next=Math.min(__textureLimit(),app.graphicsDevice.maxTextureSize);
          // A promoted request can grow. Background work must stay inside
          // the original reservation until the streamer budgets a new size.
          if (next<entry.limit || (next>entry.limit && !__isBackground(opts))) selectLimit(next);
        }
        if (entry.redirect) return;
        __checkAssetWork(opts.signal);
        return entry.native ? __loadNativeSource(app.assets,entry.asset,bytes,entry)
          : __decodeBitmap(bytes,type,meta,entry.limit,opts.signal,__imageParser(app),entry.asset);
      });
    },meta.byteLength);
  }

  // Image-only devices have no bitmap resize operation. Downsample once
  // before TextureHandler.open, retaining only the sized source for restore.
  function __resizeImage(image,size){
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
    const canBitmap=typeof createImageBitmap==='function' && parser?.device?.supportsImageBitmap!==false;
    let w=meta.width, h=meta.height;
    const resize=__fitTexture(w,h,limit);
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
          bitmap=canBitmap ? await createImageBitmap(original,{...__bitmapOptions,...fallback})
            : __resizeImage(original,fallback);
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

  // Native handles retain the source until the last owner releases it.
  const __textureOwners=new WeakMap(), __textureSizes=new WeakMap();
  let __privateTextureId=0;
  function __imageParser(app){
    return __nativeImageAvailable(app.graphicsDevice) ? app.assets.loader.getHandler('texture')?.imgParser : null;
  }
  // Predecoded pixels and selected DDS levels need no loader or URL cache
  // entry. Publish the ready resource using the registry's load event order.
  function __openTexture(registry,asset,bitmap){
    const texture=registry.loader.getHandler('texture').open(asset.file.filename,bitmap,asset);
    if (!texture) throw Error('Texture loading stopped.');
    return texture;
  }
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
  function __releaseTextureUser(entry){
    if (--entry.users===0 && !entry.decoding) entry.dispose();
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
  function __registerTexture(app,clean,url,dds,opts,limit,edge,base){
    const state=__engineFor(app), {pc}=state, registry=app.assets;
    // A secondary variant opens the same decoded image through
    // TextureHandler. A private texture never shares an editable source.
    const sources=!dds && opts.shared!==false && (state.sources ??= new Map());
    const key=sources && JSON.stringify([clean,__assetRevision(opts),edge ? Math.min(edge,limit) : limit]);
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
    const pixels=dds ? null : shared || {refs:0,pending:entry,image:null,key};
    if (pixels) {
      if (shared && pixels.pending) entry.primary=pixels.pending.controller;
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
        const last=--pixels.refs===0;
        if ((last || pixels.pending===entry) && sources && sources.get(pixels.key)===pixels)
          sources.delete(pixels.key);
        if (last) {
          pixels.image?.close?.();
          pixels.image=null;
        }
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
      if (pixels.refs!==1 || (edge && __sameTextureSize(edge,limit,next))) return;
      const size=edge ? Math.min(edge,next) : next;
      const target=edge ? base+'/'+size : base;
      const key=sources && JSON.stringify([clean,__assetRevision(opts),size]);
      // The selected size may already be in the registry. Join it instead of
      // overwriting its URL or opening a second copy of the same pixels.
      if ((target!==url && registry.getByUrl(target)) || (sources && sources.has(key))) {
        entry.redirect=next;
        dispose();
        return;
      }
      if (sources) {
        sources.delete(pixels.key);
        sources.set(key,pixels);
        pixels.key=key;
      }
      entry.limit=next;
      entry.native=useNative(next);
      if (entry.native && !native) {
        asset.file.hash=String(asset.id);
        asset.once('load',captureSource);
      } else if (native && !entry.native) asset.off('load',captureSource);
      if (target===url) return;
      // PlayCanvas indexes by URL on add/remove. Move only the unstarted
      // placeholder. No resource, loader cache or unload event exists yet.
      asset.off('remove',dispose);
      registry.remove(asset);
      if (entry.closed) return;
      asset.file.url=target;
      asset.once('remove',dispose);
      registry.add(asset);
    }
    const source=shared ? __borrowBitmap(pixels,signal,opts) : dds ? __openDds(app,clean,{...opts,signal},dds) :
      __loadRasterSource(app,clean,{...opts,signal},entry,selectLimit);
    function published(texture,bytes){
      if (entry.primary) entry.primary=null;
      if (pixels && !shared) {
        pixels.pending=null;
        // Unknown dimensions become a measured size after the first decode.
        const actual=Math.max(texture.width,texture.height);
        if (sources && !edge && actual!==entry.limit) {
          const measured=JSON.stringify([clean,__assetRevision(opts),actual]);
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
      if (dds && native) {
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
    const variant=compressed ? [] : [opts?.srgb!==false,opts?.mipmaps!==false];
    if (opts?.shared===false || (compressed && typeof opts?.onPreview==='function')) variant.push(++__privateTextureId);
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
    const base=__textureBase(clean,__assetRevision(opts),compressed,opts);
    // Resolve hard caps independently before joining a shared registry load.
    const dds=compressed ? await __selectDds(app,clean,meta,opts,cap,base) : null;
    if (opts.signal?.aborted) throw Error('Asset request aborted.');
    __checkAssetWork(opts.signal);
    const limit=dds ? dds.edge : cap;
    return __acquireTexture(app,clean,dds,opts,meta,limit,base);
  }
  function __sameTextureSize(edge,a,b){
    return !edge || a===b || (a>=edge && b>=edge);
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
    if (entry.users && !entry.asset.loaded) {
      entry.joined=true;
      __promote(entry.primary || entry.controller,opts);
    }
    entry.users++;
    let released=false;
    function dispose(){
      if (released) return;
      released=true;
      __releaseTextureUser(entry);
    }
    try {
      const gpuBytes=await __awaitEngineLoad(entry.ready,opts.signal);
      __checkAssetWork(opts.signal);
      if (entry.redirect || (!dds && !(meta.width && meta.height) && entry.joined &&
          !__sameTextureSize(__textureSizes.get(meta),entry.limit,limit))) {
        dispose();
        return __acquireTexture(app,clean,dds,opts,meta,entry.redirect || limit,base);
      }
      const texture=entry.asset.resource;
      if (entry.closed || !texture) throw Error('Texture was unloaded.');
      return {texture,width:texture.width,height:texture.height,gpuBytes,dispose};
    } catch (error) {dispose();throw error;}
  }
`;
