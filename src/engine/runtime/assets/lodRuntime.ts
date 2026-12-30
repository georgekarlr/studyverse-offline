import {DEVICE_TIER,LOD_SCALE} from '../universal/profileSource';

// Link the distance selector with either resident PlayCanvas levels or
// asynchronous project assets. Only the load callback can require asset bytes.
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
  // Retries and neighbouring controllers can receive the very same native
  // asset. Hold its identity until all overlapping loads of this path settle.
  const __lodPaths=new Map();
  function __drainLod(path,slot){
    if (slot.pending) return;
    let failure;
    for (const [value,owner] of slot.live) {
      if (owner.refs) continue;
      slot.live.delete(value);
      try {owner.unload(value);} catch (error) {failure ??= error;}
    }
    if (!slot.pending && !slot.live.size && __lodPaths.get(path)===slot) __lodPaths.delete(path);
    if (failure) throw failure;
  }
  function __releaseLod(owner){
    if (owner && --owner.refs===0) __drainLod(owner.path,owner.slot);
  }
  function __createStreamedLod(levels,options) {
    if (typeof options?.load!=='function' || typeof options?.unload!=='function' || typeof options?.show!=='function')
      throw Error('Provide LOD levels and load, show and unload callbacks.');
    const entries=__lodLevels(levels,l=>{
      const path = __normAssetPath(l.path);
      if (!__assetManifest.has(path)) throw Error('Missing LOD asset.');
      return {path,distance:l.distance};
    });
    let active=-1, current, ready, pending, disposed=false, selection=0;
    function dispose() {
      if (disposed) return;
      disposed=true;
      __assetJobs.delete(dispose);
      const job=pending, old=current;
      pending=ready=current=null;
      job?.controller.abort();
      __releaseLod(old);
    }
    __assetJobs.add(dispose);
    async function load(job){
      if (disposed || job!==pending) return;
      const path=entries[job.index].path;
      let slot=__lodPaths.get(path);
      if (!slot) __lodPaths.set(path,slot={pending:0,live:new Map()});
      slot.pending++;
      let owner;
      try {
        const value=await options.load(path,job.controller.signal);
        owner=slot.live.get(value);
        if (!owner) slot.live.set(value,owner={path,slot,refs:0,unload:options.unload.bind(options)});
        owner.refs++;
        if (disposed || job!==pending) return;
        options.show(value);
        if (disposed || job!==pending) return;
        const old=current;
        active=job.index;
        current=owner;
        owner=null;
        ready=job.promise;
        try {__releaseLod(old);}
        catch (error) {
          // A cleanup failure must not poison the published selection.
          if (!disposed && ready===job.promise) ready=Promise.resolve(value);
          throw error;
        }
        return value;
      } finally {
        if (owner) owner.refs--;
        slot.pending--;
        __drainLod(path,slot);
      }
    }
    function update(distance,tier='auto') {
      if (disposed || !Number.isFinite(distance) || distance<0) return Promise.reject(Error('Invalid LOD update.'));
      const next=__lodIndex(entries,pending?.index ?? active,distance,tier);
      if (pending) {
        if (pending.index===next) return pending.promise;
        const old=pending, ticket=++selection;
        pending=null;
        old.controller.abort();
        // Abort handlers run synchronously and can dispose or select again.
        if (disposed || ticket!==selection) return Promise.resolve();
      }
      if (active===next) return ready;
      selection++;
      const job={index:next,controller:new AbortController()};
      pending=job;
      job.promise=Promise.resolve().then(()=>load(job))
        .catch(error=>{if (!job.controller.signal.aborted) throw error;})
        .finally(()=>{if (pending===job) pending=null;});
      return job.promise;
    }
    return Object.freeze({update, dispose});
  }

`;
