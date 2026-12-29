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
      const blob=new Blob([bytes],{type});
      let w=meta.width, h=meta.height;
      const resize=__fitTexture(w,h,limit);
      let bitmap;
      try {
        bitmap=resize ? await createImageBitmap(blob,resize) : await createImageBitmap(blob);
        __checkAssetWork(opts.signal);
        if (!resize || bitmap.width>limit || bitmap.height>limit) {
          w=bitmap.width;h=bitmap.height;
          const fallback=__fitTexture(w,h,limit);
          if (fallback) {
            const original=bitmap;
            bitmap=await createImageBitmap(original,fallback);
            original.close();
            __checkAssetWork(opts.signal);
          }
        }
        if (bitmap.width>limit || bitmap.height>limit) throw Error('The browser could not resize this texture.');
        __recordTextureReduction((w*h-bitmap.width*bitmap.height)*4);
        return bitmap;
      } catch (error) {bitmap?.close();throw error;}
    });
  }

  // Use one native resource contract for raster images and streamed DDS.
  // Keep the decoded source available for PlayCanvas device restoration.
  async function __loadTexture(app, path, opts={}) {
    if (/\.dds$/i.test(path)) return __loadDds(app,path,opts);
    const {pc}=__engineFor(app);
    const limit=Math.min(__textureLimit(opts), app.graphicsDevice.maxTextureSize);
    const bitmap=await __loadTextureBitmap(path,{...opts,original:false,maxSize:limit});
    let texture, released=false;
    function dispose() {
      if (released) return;
      released=true;
      app.off('destroy',dispose);
      __textureDisposers.delete(dispose);
      texture?.destroy();
      bitmap.close();
    }
    try {
      __checkAssetWork(opts.signal);
      __engineFor(app);
      const {width,height}=bitmap;
      const mipmaps=opts.mipmaps!==false;
      texture=new pc.Texture(app.graphicsDevice,{
        width,height,mipmaps,
        format:opts.srgb===false ? pc.PIXELFORMAT_RGBA8 : pc.PIXELFORMAT_SRGBA8,
        minFilter:mipmaps ? pc.FILTER_LINEAR_MIPMAP_LINEAR : pc.FILTER_LINEAR
      });
      texture.setSource(bitmap);
      __textureDisposers.add(dispose);
      app.once('destroy',dispose);
      return {texture,width,height,gpuBytes:texture.gpuSize,dispose};
    } catch (error) {dispose();throw error;}
  }
`;
