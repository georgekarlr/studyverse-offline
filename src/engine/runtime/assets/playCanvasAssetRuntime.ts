// Injected inside the sandbox. StudyVerse owns the byte transport. PlayCanvas
// owns decoded models, animation clips, audio and their registry lifetime.
export const PLAYCANVAS_ASSET_RUNTIME = String.raw`
  const __playCanvasApps = new WeakMap(), __pendingEngineLoads = new Set();
  function __registerPlayCanvasApp(app, pc, profile) {
    __playCanvasApps.set(app, {pc, profile, loading:new Map()});
    app.once('destroy', () => __playCanvasApps.delete(app));
  }
  function __engineFor(app) {
    const state = __playCanvasApps.get(app);
    if (!state || !app.graphicsDevice || __assetDisposed) throw Error('Use an active PlayCanvas application.');
    return state;
  }
  function __awaitEngineLoad(promise,signal) {
    if (!signal) return promise;
    return new Promise((resolve,reject) => {
      const abort = () => reject(Error('Asset request aborted.'));
      signal.addEventListener('abort',abort,{once:true});
      if (signal.aborted) abort();
      promise.then(resolve,reject).finally(() => signal.removeEventListener('abort',abort));
    });
  }
  // One cancellable job per app and variant. Only in-flight work lives
  // here. Completed assets belong to the native registry.
  async function __joinEngineLoad(app,loading,key,signal,start) {
    let job = loading.get(key);
    if (!job) {
      const controller = new AbortController();
      const cancel = () => controller.abort();
      const work = {users:0, cancel, decoding:false};
      job = work;
      loading.set(key, work);
      __pendingEngineLoads.add(cancel);
      app.once('destroy', cancel);
      work.promise = start(controller,work).finally(() => {
        if (loading.get(key) === work) loading.delete(key);
        __pendingEngineLoads.delete(cancel);
        app.off('destroy', cancel);
      });
    }
    // One cancelled consumer must not cancel a second caller's decode.
    job.users++;
    try {
      return await __awaitEngineLoad(job.promise,signal);
    } finally {
      job.users--;
      // The byte broker can cancel. A PlayCanvas decode already in flight
      // completes once, then releases the result if no consumer remains.
      if (!job.users && loading.get(key) === job && !job.decoding) {
        loading.delete(key);
        job.cancel();
      }
    }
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
    const url = (opts.revision ? 'studyverse-revision/'+encodeURIComponent(opts.revision)+'/' : 'studyverse-local/') + clean;
    const registry = app.assets;
    const existing = registry.getByUrl(url);
    if (existing?.loaded && existing.resource) return existing;
    return __joinEngineLoad(app,loading,url,signal,async (controller,work)=>{
      const contents=await __readAssetBuffer(clean, {
        signal:controller.signal, priority:opts.priority, revision:opts.revision, cache:false
      },true);
      if (controller.signal.aborted) throw Error('Asset request aborted.');
      work.decoding=true;
      const asset = existing || new pc.Asset(type, type, {url, filename:clean});
      asset.file.contents = contents;
      const finishImages=model && typeof __limitModelImages==='function'
        ? __limitModelImages(app,asset,opts,controller.signal) : null;
      return new Promise((resolve,reject) => {
        let finished=false;
        const finish = ok => {
          if (finished) return;
          finished=true;
          if (!ok) controller.abort();
          finishImages?.(!ok);
          asset.off('load', loaded);
          asset.off('error', failed);
          controller.signal.removeEventListener('abort', failed);
          asset.file.contents = null;
          if (ok && work.users && !controller.signal.aborted) return resolve(asset);
          asset.unload();
          registry.remove(asset);
          reject(Error('PlayCanvas asset loading stopped.'));
        };
        const loaded = () => finish(true);
        const failed = () => finish(false);
        asset.once('load', loaded);
        asset.once('error', failed);
        controller.signal.addEventListener('abort', failed, {once:true});
        try {
          if (!existing) registry.add(asset);
          registry.load(asset);
        } catch { failed(); }
      });
    });
  }
`;
