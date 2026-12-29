import { jpegDimensions } from './jpegDimensions.js';

// Runtime-only texture choices. Raw bytes, object URLs and saved assets remain exact.
export const TEXTURE_RUNTIME = String.raw`
  const __jpegDimensions=(${jpegDimensions.toString()});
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
    if (__textureReportTimer===null) {
      __textureReportTimer=setTimeout(()=>{
        __textureReportTimer=null;
        if (!__assetDisposed) __emitAssetDiagnostic('unknown_error','decode','info');
      },1100);
    }
  }

  // The caller owns the resulting bitmap. Always close intermediate or
  // cancelled results, including browser decodes that finish after disposal.
  const __bitmapOptions={premultiplyAlpha:'none',colorSpaceConversion:'none'};
  async function __loadTextureBitmap(path,opts={},parser,entry) {
    const clean=__normAssetPath(path), meta=__assetManifest.get(clean);
    const type=meta && (meta.mimeType || meta.mediaType);
    if (!__rasterTypes.has(type)) throw Error('Choose a PNG, JPEG, WebP or AVIF texture.');
    if (typeof createImageBitmap!=='function') throw Error('Texture bitmaps are unavailable. Use a local image URL instead.');
    const limit=__textureLimit(opts);
    return __queueBitmapRead(opts,async()=>{
      const bytes=await __readAssetBuffer(clean,{...opts,cache:false},true);
      // Native and resized images use one admission budget. Let the
      // registry decode directly when no intermediate resize is needed.
      return __queueBitmap(opts,()=>entry?.native
        ? __loadNativeSource(entry.asset.registry,entry.asset,bytes,entry)
        : __decodeBitmap(bytes,type,meta,limit,opts.signal,parser,entry?.asset));
    },meta.byteLength);
  }

  async function __decodeBitmap(bytes,type,meta,limit,signal,parser,asset){
    let w=meta.width, h=meta.height;
    const resize=__fitTexture(w,h,limit);
    let bitmap;
    try {
      // PlayCanvas decodes full-size pixels with straight alpha and no
      // color conversion. Provide only brokered contents, never a network URL.
      if (resize) {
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
        bitmap=await createImageBitmap(new Blob([bytes],{type}),__bitmapOptions);
      }
      __checkAssetWork(signal);
      if (!resize || bitmap.width>limit || bitmap.height>limit) {
        w=bitmap.width;h=bitmap.height;
        const fallback=__fitTexture(w,h,limit);
        if (fallback) {
          const original=bitmap;
          bitmap=await createImageBitmap(original,{...__bitmapOptions,...fallback});
          original.close();
          __checkAssetWork(signal);
        }
      }
      if (bitmap.width>limit || bitmap.height>limit) throw Error('The browser could not resize this texture.');
      if (!meta.width || !meta.height) __textureSizes.set(meta,Math.max(w,h));
      __recordTextureReduction((w*h-bitmap.width*bitmap.height)*4);
      return bitmap;
    } catch (error) {bitmap?.close();throw error;}
  }

  // The container parser supplies each embedded image to its ordinary
  // TextureHandler. Intercept only this load's embedded PNG/JPEG data,
  // before upload, preserving PlayCanvas gamma, mip and sampler decisions.
  let __modelSequence=0;
  const __modelTag='sv-model-';
  function __loadEmbeddedImage(app,handler,asset,done,{limit,signal,priority,children}){
    const bytes=asset.file.contents;
    const png=/\.png$/i.test(asset.file.filename);
    const type=png ? 'image/png' : 'image/jpeg';
    let meta={};
    // Dimensions are only a resize hint. Always check the decoded result.
    if (limit<8192 && png && bytes.byteLength>=24) {
      const header=ArrayBuffer.isView(bytes) ? new DataView(bytes.buffer,bytes.byteOffset,24) : new DataView(bytes,0,24);
      meta.width=header.getUint32(16);
      meta.height=header.getUint32(20);
    } else if (limit<8192 && !png) {
      const header=ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength) : new Uint8Array(bytes);
      meta=__jpegDimensions(header,true) || meta;
    }
    children.add(asset);
    __queueBitmap({signal,priority},()=>
      __decodeBitmap(bytes,type,meta,limit,signal,handler.imgParser,asset)
    ).then(bitmap=>{
      if (signal.aborted || __assetDisposed || !app.graphicsDevice) {
        bitmap.close();
        done(Error('Model texture loading stopped.'));
        return;
      }
      asset.once('unload',()=>bitmap.close());
      try {done(null,bitmap);} finally {asset.file.contents=null;}
    },error=>done(error));
  }
  function __limitModelImages(app,model,opts,signal){
    const handler=app.assets.loader?.getHandler?.('texture');
    if (!handler?.addParser || !handler.removeParser || !handler.imgParser?.open ||
        typeof createImageBitmap!=='function' || app.graphicsDevice.supportsImageBitmap===false ||
        model.options?.image) return;
    const state=__engineFor(app);
    __installTextureParser(app,state);
    const limit=Math.min(app.graphicsDevice.maxTextureSize || 8192,__textureLimit(opts));
    const prefix=__modelTag+(++__modelSequence)+'-';
    const original=model.options;
    const names=new Map(), children=new Set();
    state.models.set(prefix,{limit,signal,priority:opts.priority,children});
    function restoreName(image,label){
      if (label===undefined) delete image.name;
      else image.name=label;
    }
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
        restoreName(image,names.get(image));
        names.delete(image);
        if (asset.name.startsWith(prefix)) asset.name=asset.name.slice(prefix.length);
        if (asset.resource?.name?.startsWith(prefix)) asset.resource.name=asset.resource.name.slice(prefix.length);
      }
    }};
    return function(failed){
      state.models.delete(prefix);
      model.options=original;
      // A failed GLB can skip postprocess for some embedded images.
      for (const [image,label] of names) restoreName(image,label);
      names.clear();
      if (failed) for (const asset of children) {
        asset.unload();
        app.assets?.remove(asset);
      }
    };
  }

  // The registry owns identity, load events and destruction. This parser only
  // supplies broker-backed sources. It cannot match other PlayCanvas assets.
  // Both the asset and its live texture lead to the same registry entry.
  // A retired texture must never be published by a late tracker acquisition.
  const __textureOwners=new WeakMap(), __textureSizes=new WeakMap();
  let __privateTextureId=0;
  function __installTextureParser(app,state){
    if (state.models) return;
    const handler=app.assets.loader.getHandler('texture');
    if (!handler?.addParser || !handler.imgParser) throw Error('Include the PlayCanvas texture handler.');
    // PlayCanvas selects a parser during both load and open. One stable
    // parser routes concurrent models without walking all pending GLBs.
    const models=state.models=new Map();
    function modelFor(asset){
      const name=asset?.name;
      if (!models.size || !name?.startsWith(__modelTag)) return;
      const model=models.get(name.slice(0,name.indexOf('-',__modelTag.length)+1));
      if (model && (asset.file?.contents || model.children.has(asset))) return model;
    }
    const parser={
      canParse({asset,ext}){
        return __textureOwners.get(asset)?.native===false ||
          ((ext==='png' || ext==='jpg' || ext==='jpeg') && !!modelFor(asset));
      },
      load(url,done,asset){
        const entry=__textureOwners.get(asset);
        if (entry?.data) return done(null,entry.data);
        const model=modelFor(asset);
        if (model) return __loadEmbeddedImage(app,handler,asset,done,model);
        done(Error('Texture source unavailable.'));
      },
      open(url,data,device,options){
        return data.texture || handler.imgParser.open(url,data,device,options);
      }
    };
    handler.addParser(parser);
    state.imageParser=app.graphicsDevice.supportsImageBitmap ? handler.imgParser : null;
    state.disposers.add(()=>{
      models.clear();
      handler.removeParser(parser);
    });
  }
  function __registerTexture(app,clean,url,dds,opts,limit,edge){
    const state=__engineFor(app), {pc}=state, registry=app.assets;
    const native=dds ? dds.native : !!app.graphicsDevice.supportsImageBitmap &&
      (edge ? edge<=limit : limit>=8192);
    if (!native) __installTextureParser(app,state);
    const mipmaps=opts.mipmaps!==false;
    const data=dds ? {} : {srgb:opts.srgb!==false,mipmaps,minfilter:mipmaps ? 'linear_mip_linear' : 'linear'};
    const asset=new pc.Asset('texture','texture',{url,filename:clean},data);
    const controller=new AbortController();
    // Keep the registry URL stable, but isolate a retried native decode
    // from a retired asset still finishing in the PlayCanvas loader.
    if (native) asset.file.hash=String(asset.id);
    const entry={asset,limit,native,controller,users:0,closed:false,dispose,ready:null,data:null};
    let bitmap=null;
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
      bitmap?.close?.();
      bitmap=null;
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
    if (native && !dds) {
      // Retain the native bitmap for device restoration until final unload.
      // A late decode after removal has no remaining owner.
      asset.once('load',()=>{
        const pixels=asset.resource?.getSource();
        if (entry.closed) pixels?.close?.();
        else bitmap=pixels;
      });
    }
    const source=dds ? __openDds(app,clean,{...opts,signal},dds) :
      __loadTextureBitmap(clean,{...opts,signal,original:false,maxSize:limit},state.imageParser,entry);
    entry.ready=source.then(result=>{
      // Do not capture the DDS selection in the registry callbacks. A full
      // source can be much larger than the selected texture's backing store.
      if (result===asset) {
        const texture=asset.resource;
        if (entry.closed || !texture || texture.width>limit || texture.height>limit)
          throw Error('Unsupported texture dimensions.');
        if (!edge) __textureSizes.set(__assetManifest.get(clean),Math.max(texture.width,texture.height));
        __textureOwners.set(texture,entry);
        return texture.gpuSize;
      }
      if (native) {
        __checkAssetWork(signal);
        return __loadNativeSource(registry,asset,result.contents,entry).then(()=>{
          const texture=asset.resource;
          if (entry.closed || !texture || texture.width!==result.width ||
              texture.height!==result.height || texture.format!==result.format)
            throw Error('Unsupported DDS texture.');
          __textureOwners.set(texture,entry);
          return result.gpuBytes;
        });
      }
      const texture=result.texture;
      if (entry.closed) {
        if (texture) texture.destroy();
        else result.close();
        throw Error('Texture was unloaded.');
      }
      // Keep raster pixels for native device recovery until unload.
      if (!texture) bitmap=result;
      try {
        __checkAssetWork(controller.signal);
        entry.data=result;
        let failure;
        const failed=asset.once('error',err=>{failure=err;});
        try {registry.load(asset);} finally {failed.off();}
        if (failure || entry.closed || !asset.resource) throw failure || Error('Texture loading stopped.');
        __textureOwners.set(asset.resource,entry);
        return texture ? result.gpuBytes : asset.resource.gpuSize;
      } catch (error) {
        if (texture && !entry.closed && !asset.resource) texture.destroy();
        throw error;
      } finally {entry.data=null;}
    }).catch(error=>{dispose();throw error;});
    try {registry.add(asset);}
    catch (error) {dispose();entry.ready.catch(()=>{});throw error;}
    return entry;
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
    const variant=compressed ? [] : [opts.srgb!==false,opts.mipmaps!==false];
    if (opts.shared===false || (compressed && typeof opts.onPreview==='function')) variant.push(++__privateTextureId);
    const base='studyverse-texture/'+encodeURIComponent(JSON.stringify([clean,__assetRevision(opts),variant]));
    // Resolve hard caps independently before joining a shared registry load.
    const dds=compressed ? await __selectDds(app,clean,meta,opts,cap,base) : null;
    __checkAssetWork(opts.signal);
    const limit=dds ? dds.edge : cap;
    return __acquireTexture(app,clean,dds,opts,meta,limit,base);
  }
  function __sameTextureSize(edge,a,b){
    return !edge || a===b || (a>=edge && b>=edge);
  }
  async function __acquireTexture(app,clean,dds,opts,meta,limit,base) {
    // Older projects lack dimensions. Coalesce the first decode per variant,
    // then compare its own size limit against the measured source extent.
    const known=dds || (meta.width>0 && meta.height>0);
    const edge=dds ? limit : known ? Math.max(meta.width,meta.height) : __textureSizes.get(meta);
    let entry=known ? null : __textureOwners.get(app.assets.getByUrl(base));
    if (!entry || !__sameTextureSize(edge,entry.limit,limit)) {
      const url=edge ? base+'/'+Math.min(edge,limit) : base;
      entry=(edge && __textureOwners.get(app.assets.getByUrl(url))) ||
        __registerTexture(app,clean,url,dds,opts,limit,edge);
    }
    entry.users++;
    let released=false;
    function dispose(){
      if (released) return;
      released=true;
      if (--entry.users===0 && !entry.decoding) entry.dispose();
    }
    try {
      const gpuBytes=await __awaitEngineLoad(entry.ready,opts.signal);
      __checkAssetWork(opts.signal);
      if (!edge && !__sameTextureSize(__textureSizes.get(meta),entry.limit,limit)) {
        dispose();
        return __acquireTexture(app,clean,dds,opts,meta,limit,base);
      }
      const texture=entry.asset.resource;
      if (entry.closed || !texture) throw Error('Texture was unloaded.');
      return {texture,width:texture.width,height:texture.height,gpuBytes,dispose};
    } catch (error) {dispose();throw error;}
  }
`;
