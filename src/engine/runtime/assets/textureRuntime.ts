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

  // Only the local Three.js adapter calls this for an explicitly tagged
  // colour map. The image and its URL may still be used by other consumers.
  function __fitColorMap(url,source) {
    if (__assetDisposed || !source || typeof url!=='string' || !url.startsWith('blob:')) return source;
    if ((source.currentSrc || source.src)!==url) return source;
    const w=source.naturalWidth, h=source.naturalHeight;
    const size=__fitTexture(w,h,__textureLimit());
    if (!size) return source;
    let entry;
    for (const [path,current] of __cachedAssetUrls) {
      if (current===url) {entry=__assetManifest.get(path);break;}
    }
    if (!entry || !['image/jpeg','image/png'].includes(entry.mimeType || entry.mediaType)) return source;
    const canvas=document.createElement('canvas');
    canvas.width=size.resizeWidth;
    canvas.height=size.resizeHeight;
    const ctx=canvas.getContext('2d');
    if (!ctx) return source;
    ctx.imageSmoothingEnabled=true;
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(source,0,0,canvas.width,canvas.height);
    __recordTextureReduction((w*h-canvas.width*canvas.height)*4);
    return canvas;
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
`;
