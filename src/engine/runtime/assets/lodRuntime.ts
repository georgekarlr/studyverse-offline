import {DEVICE_TIER,LOD_SCALE} from '../universal/profileSource';

// Link the distance selector with either resident PlayCanvas levels or
// asynchronous project assets. Only streamed levels depend on the broker.
export const LOD_SELECTION=String.raw`
  // The SDK publishes scale once per profile change, independent of texture size.
  const __lodScales=Object.freeze(${JSON.stringify(LOD_SCALE)});
  let __lodScale, __defaultLodScale=__lodScales.high;
  function __setLodScale(scale){__lodScale=scale;}
  function __lodLevels(levels,make) {
    if (__assetDisposed || !Array.isArray(levels) || !levels.length || levels.length>16)
      throw Error('Provide one to sixteen LOD levels.');
    return levels.map((level,i)=>{
      if (!Number.isFinite(level?.distance) || (i ? level.distance<=levels[i-1].distance : level.distance!==0))
        throw Error('Use ascending LOD distances starting at zero.');
      return make(level);
    });
  }
  function __lodIndex(entries,previous,distance,tier) {
    const d=distance*(tier==='auto' ? __lodScale ?? __defaultLodScale : __lodScales[tier]);
    let next=Math.max(0,previous);
    const margin=previous>=0 ? 0.08 : 0;
    while (next+1<entries.length && d>=entries[next+1].distance*(1+margin)) next++;
    while (next && d<entries[next].distance*(1-margin)) next--;
    return next;
  }
`;

export const RESIDENT_LOD=String.raw`
  function __createLod(levels,options) {
    const engine=__engineFor(options?.app);
    const targets=new Set();
    const entries=__lodLevels(levels,level=>{
      const target=level.mesh || level.entity, key=level.mesh ? 'visible' : 'enabled';
      const Type=level.mesh ? engine.pc.MeshInstance : engine.pc.Entity;
      if (!Type || !(target instanceof Type) || targets.has(target) || (level.mesh && level.entity))
        throw Error('Provide a distinct PlayCanvas mesh instance or entity per level.');
      targets.add(target);
      // Entity.enabled includes ancestor state. Until the parent is active
      // the local value is unknown, so leave the entity untouched.
      const hidden=level.entity && target.parent!==undefined && !target.parent?.enabled;
      return {target,key,original:hidden ? undefined : target[key],distance:level.distance};
    });
    let active=-1, disposed=false;
    function watch(entry,index) {
      const entity=entry.target;
      let release;
      function detach(){release?.();release=null;}
      function clear(){
        detach();
        inserted.off();
        removed.off();
        destroyed.off();
        entry.clear=null;
      }
      function capture(){
        if (!entity.parent?.enabled) return;
        entry.original=entity.enabled;
        clear();
        if (active>=0) entity.enabled=active===index;
      }
      function bind(){
        detach();
        if (entity.parent?.enabled) capture();
        else if (entity.parent) release=engine.observe(entity.parent,capture);
      }
      const inserted=entity.on('insert',bind);
      const removed=entity.on('remove',detach);
      const destroyed=entity.once('destroy',clear);
      entry.clear=clear;
      bind();
    }
    function select(index,value){
      const entry=entries[index];
      if (entry.original!==undefined) entry.target[entry.key]=value;
    }
    function update(distance,tier='auto') {
      if (disposed || !Number.isFinite(distance) || distance<0) throw Error('Invalid LOD update.');
      const next=__lodIndex(entries,active,distance,tier);
      if (active!==next) {
        const previous=active;
        active=next;
        if (previous<0) {
          for (let i=0;i<entries.length;i++) select(i,i===next);
        } else {
          select(previous,false);
          select(next,true);
        }
      }
      return entries[active].target;
    }
    function dispose(){
      if (disposed) return;
      disposed=true;
      engine.disposers.delete(dispose);
      for (const entry of entries) {
        entry.clear?.();
        if (active>=0 && entry.original!==undefined) entry.target[entry.key]=entry.original;
      }
    }
    engine.disposers.add(dispose);
    entries.forEach((entry,i)=>{if (entry.original===undefined) watch(entry,i);});
    return Object.freeze({update,dispose});
  }
`;

export const STREAMED_LOD=String.raw`
  ${DEVICE_TIER}
  function __refreshStreamedTier(){
    if (__lodScale===undefined)
      __defaultLodScale=__lodScales[__deviceTier(__assetThreads,__assetRam,__smallWorkingSet())];
  }
  // Keep the current model until its replacement is ready.
  function __createStreamedLod(levels,options) {
    if (typeof options?.load!=='function' || typeof options?.unload!=='function' || typeof options?.show!=='function')
      throw Error('Provide LOD levels and load, show and unload callbacks.');
    const entries=__lodLevels(levels,l=>{
      const path = __normAssetPath(l.path);
      if (!__assetManifest.has(path)) throw Error('Missing LOD asset.');
      return {path,distance:l.distance};
    });
    let active = -1, current, ready, pending, disposed = false;
    function drop(index, value) {
      if (index < 0) return;
      try { options.unload(value); } finally { __studyVerseAssetsApi.release(entries[index].path); }
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      __assetJobs.delete(dispose);
      pending?.controller.abort();
      pending = null;
      const old = current;
      ready = current = null;
      drop(active, old);
    }
    __assetJobs.add(dispose);
    function update(distance, tier = 'auto') {
      if (disposed || !Number.isFinite(distance) || distance < 0) return Promise.reject(Error('Invalid LOD update.'));
      const next=__lodIndex(entries,pending?.index ?? active,distance,tier);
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
        // The callback can dispose the group or select a different level.
        // Until publication the job still owns this value, even on reentry.
        if (disposed || job !== pending) { drop(next,value); return; }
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
