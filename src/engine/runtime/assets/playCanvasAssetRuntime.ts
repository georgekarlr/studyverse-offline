// Injected inside the sandbox. StudyVerse owns the byte transport. PlayCanvas
// owns decoded models, animation clips, audio and their registry lifetime.
export const APP_ASSET_REGISTRY = String.raw`
  // Exactly one asset teardown per app. Remove it before callbacks can
  // re-enter the broker. A sandbox shutdown can also precede app.destroy().
  const __playCanvasApps = new Map();
  function __registerPlayCanvasApp(app, pc, observe) {
    if (__assetDisposed || __playCanvasApps.has(app)) return;
    const disposers=new Set();
    let loading;
    function close(){
      if (!__playCanvasApps.delete(app)) return;
      app.off('destroy',close);
      if (loading) {
        for (const job of loading.values()) job.controller.abort();
        loading.clear();
      }
      for (const dispose of disposers) {try {dispose();} catch {}}
      disposers.clear();
    }
    __playCanvasApps.set(app,{pc,observe,disposers,close,get loading(){return loading??=new Map();}});
    app.once('destroy',close);
  }
  function __engineFor(app) {
    const state = __playCanvasApps.get(app);
    if (!state || !app.graphicsDevice || __assetDisposed) throw Error('Use an active PlayCanvas application.');
    return state;
  }
`;

export const ASSET_PRIORITY=String.raw`
  // The request signal follows a load through the byte, image and
  // registry stages. Promote only the shared job, never a caller's signal.
  const __loadContexts=new WeakMap();
  function __trackPriority(controller,opts,reservation){
    const parent=opts?.signal && __loadContexts.get(opts.signal);
    const background=opts?.priority==='background';
    if (parent || background || reservation)
      __loadContexts.set(controller.signal,parent || {background,reservation});
  }
  function __isBackground(opts){
    return opts?.priority==='background' && __loadContexts.get(opts.signal)?.background!==false;
  }
  function __promote(controller,opts){
    if (!controller) return;
    const work=__loadContexts.get(controller.signal);
    if (!work?.background) return;
    // A second background caller can join an existing registry load. Keep
    // its promotion connected without coupling either caller's cancellation.
    if (__isBackground(opts)) {
      const caller=__loadContexts.get(opts.signal);
      if (caller && caller!==work) (caller.joined ??= new Set()).add(controller);
      return;
    }
    work.background=false;
    if (work.tx) work.tx.background=false;
    if (work.joined) {
      for (const job of work.joined) __promote(job);
      work.joined.clear();
    }
    work.pump?.();
  }
`;

export const SHARED_REQUESTS=String.raw`
  function __awaitEngineLoad(promise,signal,onAbort) {
    if (!signal) return promise;
    return new Promise((resolve,reject) => {
      const abort = () => {
        reject(Error('Asset request aborted.'));
        onAbort?.();
      };
      signal.addEventListener('abort',abort,{once:true});
      if (signal.aborted) abort();
      promise.then(resolve,reject).finally(() => signal.removeEventListener('abort',abort));
    });
  }
  // Keep only in-flight jobs here. Completed assets belong to the
  // native registry or the object URL cache.
  function __joinEngineLoad(loading,key,opts,start) {
    const signal=opts?.signal;
    let job = loading.get(key);
    if (!job) {
      const controller = new AbortController();
      __trackPriority(controller,opts);
      const work = {users:0, controller, decoding:false};
      job = work;
      loading.set(key, work);
      work.promise = start(controller,work).finally(() => {
        if (loading.get(key) === work) loading.delete(key);
      });
    } else __promote(job.controller,opts);
    // Count interested callers until completion. Drop cancellations
    // synchronously, before a cached read can publish an unwanted URL.
    job.users++;
    if (!signal) return job.promise;
    return __awaitEngineLoad(job.promise,signal,()=>{
      // A native decode in flight releases its result on completion.
      if (--job.users===0 && loading.get(key)===job) {
        if (job.decoding) job.cancelImages?.();
        else {
          loading.delete(key);
          job.controller.abort();
        }
      }
    });
  }
`;

export const PLAYCANVAS_ASSET_RUNTIME=String.raw`
  function __engineAssetUrl(clean,revision) {
    return (revision ? 'studyverse-revision/'+encodeURIComponent(revision)+'/' : 'studyverse-local/') + clean;
  }
  function __newEngineAsset(pc,registry,type,url,clean,privateModel) {
    const asset=new pc.Asset(type,type,{url,filename:clean});
    // A private container has a unique URL that no later load will reuse.
    if (privateModel) asset.once('unload',registry.remove,registry);
    return asset;
  }
  async function __loadEngineAsset(app, path, type, opts = {}) {
    const {pc, loading} = __engineFor(app);
    const clean = __normAssetPath(path);
    const meta = __assetManifest.get(clean);
    const mime = meta?.mimeType || meta?.mediaType || '';
    const model = type === 'container';
    if (!meta || !(model ? /\.glb$/i.test(clean) && mime === 'model/gltf-binary' :
        /\.(wav|mp3|ogg|flac)$/i.test(clean) && mime.startsWith('audio/'))) {
      throw Error(model ? 'Choose a local GLB model.' : 'Choose a local audio clip.');
    }
    const signal = opts.signal;
    if (signal?.aborted) throw Error('Asset request aborted.');
    // A managed GLB request opts in to the native container parser. Keep
    // custom project handlers and avoid constructing one for unused models.
    const registry=app.assets;
    if (model && !registry.loader.getHandler('container'))
      registry.loader.addHandler('container',new pc.ContainerHandler(app));
    const revision=__assetRevision(opts);
    const privateModel=model && opts.shared===false;
    const url=privateModel ? 'studyverse-private/'+(++__privateAssetId)+'/'+clean :
      __engineAssetUrl(clean,revision);
    // Verified geometry-only containers need no image callbacks or variants.
    if (model && meta.modelGpu?.images.length!==0)
      return __loadModelVariant(app,clean,url,revision,opts,meta.modelGpu?.images,privateModel);
    const existing = registry.getByUrl(url);
    if (existing?.loaded && existing.resource) return existing;
    if (!model && !registry.loader.getHandler('audio'))
      throw Error('Provide a native AudioHandler and SoundManager in AppOptions.');
    return __joinEngineLoad(loading,url,opts,async (controller,work)=>{
      const contents=await __readAssetBuffer(clean, {
        signal:controller.signal, priority:opts.priority, revision, cache:false
      },true);
      if (controller.signal.aborted) throw Error('Asset request aborted.');
      const asset = existing || __newEngineAsset(pc,registry,type,url,clean,privateModel);
      return __loadNativeSource(registry,asset,contents,work,!existing);
    });
  }
`;

export const NATIVE_SOURCE=String.raw`
  let __privateAssetId=0;
  // The registered PlayCanvas handler consumes verified local bytes exactly
  // once. Keep them alive through asynchronous parsing, including DDS fetch.
  function __loadNativeSource(registry,asset,contents,work,add=false,finishImages) {
    const {controller}=work;
    work.decoding=true;
    asset.file.contents=contents;
    return new Promise((resolve,reject)=>{
      function finish(ok) {
        if (!work.decoding) return;
        work.decoding=false;
        asset.off('load',loaded);
        asset.off('error',failed);
        controller.signal.removeEventListener('abort',aborted);
        if (!ok) controller.abort();
        finishImages?.(!ok);
        asset.file.contents=null;
        if (ok && work.users && !controller.signal.aborted) return resolve(asset);
        if (!work.closed || ok) {
          asset.unload();
          registry.remove(asset);
        }
        reject(Error('PlayCanvas asset loading stopped.'));
      }
      function loaded(){finish(true);}
      function failed(){finish(false);}
      function aborted(){
        // Native texture decoders may still need the source. Reject now
        // and let the final event release late CPU and GPU resources.
        if (work.native && asset.loading) reject(Error('PlayCanvas asset loading stopped.'));
        else failed();
      }
      asset.once('load',loaded);
      asset.once('error',failed);
      controller.signal.addEventListener('abort',aborted,{once:true});
      try {
        if (add) registry.add(asset);
        registry.load(asset);
      } catch {failed();}
    });
  }
`;
