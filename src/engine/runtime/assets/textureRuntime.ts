// Runtime-only texture choices. Raw bytes, object URLs and saved assets remain exact.
export const TEXTURE_RUNTIME = String.raw`
  let __textureMode='auto', __optimizedTextures=0, __avoidedTextureBytes=0;
  const __rasterTypes=new Set(['image/jpeg','image/png','image/webp','image/avif']);
  function __setTextureQuality(mode) {
    if (!['auto','performance','balanced','high','ultra','original'].includes(mode))
      throw Error('Unknown texture quality.');
    __textureMode=mode;
  }
  function __textureLimit(opts={}) {
    if (opts.original===true) return 8192;
    if (opts.maxSize!=null) {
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
    if (__textureReportTimer===null) {
      __textureReportTimer=setTimeout(()=>{
        __textureReportTimer=null;
        if (!__assetDisposed) __emitAssetDiagnostic('unknown_error','decode','info');
      },1100);
    }
  }

  // The caller owns the resulting bitmap. Always close intermediate or
  // cancelled results, including browser decodes that finish after disposal.
  async function __loadTextureBitmap(path,opts={}) {
    const clean=__normAssetPath(path), meta=__assetManifest.get(clean);
    const type=meta && (meta.mimeType || meta.mediaType);
    if (!__rasterTypes.has(type)) throw Error('Choose a PNG, JPEG, WebP or AVIF texture.');
    if (typeof createImageBitmap!=='function') throw Error('Texture bitmaps are unavailable. Use a local image URL instead.');
    return __queueBitmap(opts,async()=>{
      const limit=__textureLimit(opts);
      const bytes=await __requestFromHost(clean,'bytes',{...opts,cache:__cachedEncodedEntries.has(clean)});
      __checkAssetWork(opts.signal);
      return __decodeBitmap(bytes,type,meta,limit,opts.signal);
    });
  }

  async function __decodeBitmap(bytes,type,meta,limit,signal,decode){
    const blob=new Blob([bytes],{type});
    let w=meta.width, h=meta.height;
    const resize=__fitTexture(w,h,limit);
    let bitmap;
    try {
      bitmap=await createImageBitmap(blob,resize ? {...decode,...resize} : decode);
      __checkAssetWork(signal);
      if (!resize || bitmap.width>limit || bitmap.height>limit) {
        w=bitmap.width;h=bitmap.height;
        const fallback=__fitTexture(w,h,limit);
        if (fallback) {
          const original=bitmap;
          bitmap=await createImageBitmap(original,{...decode,...fallback});
          original.close();
          __checkAssetWork(signal);
        }
      }
      if (bitmap.width>limit || bitmap.height>limit) throw Error('The browser could not resize this texture.');
      __recordTextureReduction((w*h-bitmap.width*bitmap.height)*4);
      return bitmap;
    } catch (error) {bitmap?.close();throw error;}
  }

  // The container parser supplies each embedded image to its ordinary
  // TextureHandler. Intercept only this load's embedded PNG/JPEG data,
  // before upload, preserving PlayCanvas gamma, mip and sampler decisions.
  let __modelSequence=0;
  const __embeddedLane=__assetLane(128);
  function __limitModelImages(app,model,opts,signal){
    const handler=app.assets.loader?.getHandler?.('texture');
    if (!handler?.addParser || !handler.removeParser || !handler.imgParser?.open ||
        typeof createImageBitmap!=='function' || app.graphicsDevice.supportsImageBitmap===false ||
        model.options?.image) return;
    const limit=Math.min(app.graphicsDevice.maxTextureSize || 8192,__textureLimit(opts));
    const prefix='sv-model-'+(++__modelSequence)+'-';
    const original=model.options;
    const names=new Map(), children=new Set();
    const parser={
      canParse({asset,ext}){
        return (ext==='png' || ext==='jpg' || ext==='jpeg') &&
          !!asset?.file?.contents && asset.name.startsWith(prefix);
      },
      load(url,done,asset){
        const bytes=asset.file.contents;
        const png=/\.png$/i.test(asset.file.filename);
        const type=png ? 'image/png' : 'image/jpeg';
        const meta={};
        // Dimensions are only a resize hint. Always check the decoded result.
        if (png && bytes.byteLength>=24) {
          const header=new DataView(bytes);
          meta.width=header.getUint32(16);
          meta.height=header.getUint32(20);
        }
        children.add(asset);
        __embeddedLane({signal,priority:opts.priority},()=>
          __decodeBitmap(bytes,type,meta,limit,signal,{premultiplyAlpha:'none',colorSpaceConversion:'none'})
        ).then(bitmap=>{
          if (signal.aborted || __assetDisposed || !app.graphicsDevice) {
            bitmap.close();
            done(Error('Model texture loading stopped.'));
            return;
          }
          asset.once('unload',()=>bitmap.close());
          done(null,bitmap);
          asset.file.contents=null;
        },error=>done(error));
      },
      open(url,data,device,options){
        return handler.imgParser.open(url,data,device,options);
      }
    };
    // Temporary tags distinguish concurrent container loads from project
    // textures. Restore authored labels before material construction.
    model.options={...original,image:{
      preprocess(image){
        if (!Number.isInteger(image.bufferView) || !['image/png','image/jpeg'].includes(image.mimeType)) return;
        names.set(image,image.name);
        image.name=prefix+(image.name || 'gltf-texture');
      },
      postprocess(image,asset){
        if (!names.has(image)) return;
        const label=names.get(image);
        if (label===undefined) delete image.name;
        else image.name=label;
        if (asset.name.startsWith(prefix)) asset.name=asset.name.slice(prefix.length);
        if (asset.resource?.name?.startsWith(prefix)) asset.resource.name=asset.resource.name.slice(prefix.length);
      }
    }};
    handler.addParser(parser);
    return function(failed){
      handler.removeParser(parser);
      model.options=original;
      if (failed) for (const asset of children) {
        asset.unload();
        app.assets?.remove(asset);
      }
    };
  }

  async function __openRaster(app, path, opts) {
    const {pc}=__engineFor(app);
    const bitmap=await __loadTextureBitmap(path,opts);
    let texture;
    try {
      __checkAssetWork(opts.signal);
      __engineFor(app);
      const mipmaps=opts.mipmaps!==false;
      texture=new pc.Texture(app.graphicsDevice,{
        width:bitmap.width,height:bitmap.height,mipmaps,
        format:opts.srgb===false ? pc.PIXELFORMAT_RGBA8 : pc.PIXELFORMAT_SRGBA8,
        minFilter:mipmaps ? pc.FILTER_LINEAR_MIPMAP_LINEAR : pc.FILTER_LINEAR
      });
      texture.setSource(bitmap);
      return {texture,source:bitmap,gpuBytes:texture.gpuSize};
    } catch (error) {texture?.destroy();bitmap.close();throw error;}
  }

  // Registry identity is per application and upload configuration. The
  // weak metadata holds only lifetime information, never a second cache.
  const __textureOwners=new WeakMap();
  let __privateTextureId=0;
  function __registerTexture(app,clean,url,dds,opts) {
    const {pc}=__engineFor(app), registry=app.assets;
    const asset=new pc.Asset('texture','texture',{url,filename:clean});
    const controller=new AbortController();
    const entry={asset,users:0,closed:false,dispose,ready:null};
    function dispose(){
      if (entry.closed) return;
      entry.closed=true;
      app.off('destroy',dispose);
      __textureDisposers.delete(dispose);
      controller.abort();
      asset.loading=false;
      registry.remove(asset);
      asset.unload();
    }
    __textureOwners.set(asset,entry);
    __textureDisposers.add(dispose);
    app.once('destroy',dispose);
    asset.loading=true;
    const options={...opts,signal:controller.signal};
    const source=dds ? __openDds(app,clean,options,asset) : __openRaster(app,clean,options);
    entry.ready=source.then(result=>{
      if (entry.closed || __assetDisposed) {
        result.texture.destroy();
        result.source?.close();
        throw Error('Texture loading stopped.');
      }
      asset.loading=false;
      asset.loaded=true;
      // Keep ImageBitmap available for native device recovery until unload.
      if (result.source) asset.once('unload',()=>result.source.close());
      asset.resource=result.texture;
      asset.fire('load',asset);
      return result.gpuBytes;
    }).catch(error=>{dispose();throw error;});
    try {registry.add(asset);}
    catch (error) {dispose();entry.ready.catch(()=>{});throw error;}
    return entry;
  }

  async function __loadTexture(app,path,opts={}) {
    __checkAssetWork(opts.signal);
    __engineFor(app);
    const clean=__normAssetPath(path), dds=/\.dds$/i.test(clean);
    const limit=Math.min(__textureLimit(opts),app.graphicsDevice.maxTextureSize);
    const variant=dds ? [limit,opts.maxSize!=null && !opts.original] :
      [limit,opts.srgb!==false,opts.mipmaps!==false];
    // Preview callbacks have individual timing and cancellation semantics.
    if (opts.shared===false || (dds && typeof opts.onPreview==='function')) variant.push(++__privateTextureId);
    const url='studyverse-texture/'+encodeURIComponent(JSON.stringify([clean,opts.revision,variant]));
    const current=__textureOwners.get(app.assets.getByUrl(url));
    const entry=current || __registerTexture(app,clean,url,dds,
      dds ? opts : {...opts,original:false,maxSize:limit});
    entry.users++;
    let released=false;
    function dispose(){
      if (released) return;
      released=true;
      if (--entry.users===0) entry.dispose();
    }
    try {
      const gpuBytes=await __awaitEngineLoad(entry.ready,opts.signal);
      __checkAssetWork(opts.signal);
      const texture=entry.asset.resource;
      if (entry.closed || !texture) throw Error('Texture was unloaded.');
      return {texture,width:texture.width,height:texture.height,gpuBytes,dispose};
    } catch (error) {dispose();throw error;}
  }
`;
