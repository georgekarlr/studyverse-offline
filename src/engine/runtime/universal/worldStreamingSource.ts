// Embedded in the guest SDK alongside its shared resource tracker and pressure observers.
export const WORLD_STREAMING_SOURCE = String.raw`
  // All worlds in this guest compete for the same working set.
  let pendingWorldBytes=0;
  function createWorldStreamer(options) {
    var opts = options || {};
    var manifest = Array.isArray(opts.zones) ? opts.zones : [];
    if (!manifest.length || manifest.length > 256 || typeof opts.loadAsset !== 'function') {
      throw new Error('Invalid world streaming configuration.');
    }
    var loadAsset = opts.loadAsset;
    var releaseAsset = typeof opts.releaseAsset === 'function' ? opts.releaseAsset : null;
    var maxPrefetch = Number(opts.maxPrefetch === undefined ? 2 : opts.maxPrefetch);
    maxPrefetch = Number.isFinite(maxPrefetch) ? Math.max(0, Math.min(4, Math.floor(maxPrefetch))) : 2;
    var availableRam = typeof navigator !== 'undefined' ? navigator.deviceMemory : null;
    var policyBudget = typeof window !== 'undefined' ? window.__STUDYVERSE_POLICY__?.workingSetBudgetBytes : null;
    var compact = (availableRam>0 && availableRam<=2) || (policyBudget>0 && policyBudget<=64*1024*1024);
    if (compact) maxPrefetch=Math.min(1,maxPrefetch);
    var zonesById = new Map(), records = new Map(), assets = new Map(), queue = [];
    var activeReads = 0, activeZoneId = null, checkpointZoneId = null, targetZoneId = null;
    var pausedOnError = false, disposed = false, transitionSeq = 0, backgroundTimer = null;

    function uniquePaths(value) {
      if (value === undefined) return [];
      if (!Array.isArray(value) || value.length > 128) throw new Error('Invalid zone asset list.');
      var list = value.map(function(path) {
        if (typeof path !== 'string' || !path || path.length > 240 || path.split('/').some(function(part) {
          return !part || part === '.' || part === '..' || part !== part.trim();
        }) || path.indexOf(':') >= 0 || path.indexOf(String.fromCharCode(92)) >= 0) throw new Error('Invalid zone asset reference.');
        return path.normalize('NFC');
      });
      return Array.from(new Set(list));
    }
    for (var i = 0; i < manifest.length; i++) {
      var z = manifest[i];
      if (!z || typeof z.id !== 'string' || !/^[A-Za-z0-9_-]{1,48}$/.test(z.id.trim()) || zonesById.has(z.id.trim())) {
        throw new Error('Invalid or duplicate world zone.');
      }
      var id = z.id.trim(), required = uniquePaths(z.requiredAssets);
      var optional = uniquePaths(z.optionalAssets).filter(function(path) { return required.indexOf(path) < 0; });
      if (required.length + optional.length > 128) throw new Error('Zone asset limit exceeded.');
      var neighbors = Array.isArray(z.neighbors) ? Array.from(new Set(z.neighbors.map(function(n) { return String(n).trim(); }))) : [];
      if (neighbors.length > 32) throw new Error('Zone neighbor limit exceeded.');
      zonesById.set(id, Object.freeze({ id: id, neighbors: Object.freeze(neighbors),
        priority: Number.isFinite(z.priority) ? z.priority : 0,
        requiredAssets: Object.freeze(required), optionalAssets: Object.freeze(optional) }));
    }
    zonesById.forEach(function(zone) {
      zone.neighbors.forEach(function(id) {
        if (!zonesById.has(id) || id === zone.id) throw new Error('Invalid world zone neighbor.');
      });
    });

    // Transfer ownership only when requested. A custom release callback
    // always retains control of its own lifetime.
    let readyAssets=0;
    var gpuCache=opts.manageGpuAssets===true && !releaseAsset ? resourceTracker(null,retireAsset) : null;
    function retireAsset(path) {
      const entry=assets.get(path);
      if (entry?.state!=='ready') return;
      assets.delete(path);
      readyAssets--;
      // Preserve unrelated claims and checkpoints. Reacquire missing assets
      // on demand, never from inside the native unload callback.
      for (const record of entry.owners) {
        record.claims.delete(path);
        if (record.zone.requiredAssets.includes(path)) {
          record.ready=false;
          record.stale=true;
        } else record.optionalStarted=false;
      }
    }
    function prefetchPaused() {
      return memoryPressure || gameplayPaused || (typeof document!=='undefined' && document.hidden) ||
        appBindings.get(opts.app)?.idle===true;
    }
    // Retries keep the original claim, owners and queue priority.
    const deferred=Symbol(), overBudget=Symbol();
    function variant(path,forecast) {
      const app=opts.app || soleApp(), device=app?.graphicsDevice;
      const cap=typeof __textureLimit==='function' ? Math.min(device?.maxTextureSize || 8192,__textureLimit()) : 0;
      const value=typeof opts.revision==='function' ? opts.revision(path) : opts.revision;
      const revision=typeof value==='string' ? value : '';
      if (forecast && forecast.app===app && forecast.device===device &&
          forecast.cap===cap && forecast.revision===revision) return forecast;
      return {app,device,cap,revision};
    }
    function metadata(path) {
      return typeof __assetManifest!=='undefined' ? __assetManifest.get(path) : window.StudyVerseAssets?.getMetadata?.(path);
    }
    function compatible(path,old,next) {
      if (old.device!==next.device || old.app!==next.app || old.revision!==next.revision) return false;
      if (old.cap===next.cap) return true;
      const meta=metadata(path), type=meta?.mimeType || meta?.mediaType;
      if (/\.dds$/i.test(path)) {
        const levels=meta && typeof __ddsLayouts!=='undefined' && __ddsLayouts.get(meta)?.mips;
        try {
          return !!levels && __ddsFirstLevel(next.device,levels,old.cap,false)===__ddsFirstLevel(next.device,levels,next.cap,false);
        } catch (_e) { return false; }
      }
      if (meta?.modelGpu) {
        const limit=Math.min(old.cap,next.cap);
        return meta.modelGpu.textureSizes.every(n=>n<=limit);
      }
      if (type==='model/gltf-binary' || /\.glb$/i.test(path)) return false;
      if (typeof __rasterTypes==='undefined' || !__rasterTypes.has(type)) return true;
      const edge=Math.max(meta.width||0,meta.height||0,__textureSizes.get(meta)||0);
      return !!edge && __sameTextureSize(edge,old.cap,next.cap);
    }
    // A prefetched zone may have been prepared at another quality. Never
    // invalidate a live scene, a checkpoint or a shared in-flight upload.
    function refreshDestination(zone) {
      if (!gpuCache || !readyAssets || zone.id===activeZoneId || zone.id===checkpointZoneId) return;
      const active=records.get(activeZoneId), checkpoint=records.get(checkpointZoneId);
      function check(path) {
        const e=assets.get(path);
        if (e?.state!=='ready' || e.owners.has(active) || e.owners.has(checkpoint)) return;
        const hit=gpuCache.peek(path);
        if (!hit) return;
        try {
          if (compatible(path,hit.variant,variant(path))) return;
        } catch (_e) { /* Resolve a failing revision through the normal load error path. */ }
        retireAsset(path);
        safeRelease(path);
      }
      zone.requiredAssets.forEach(check);
      if (records.get(zone.id)?.optionalStarted) zone.optionalAssets.forEach(check);
    }
    function registeredModel(path,selection) {
      if (!selection.app || typeof __registeredModel!=='function') return;
      const {app,revision,cap}=selection;
      const groups=__playCanvasApps.get(app)?.modelGroups;
      const group=groups?.get(__engineAssetUrl(path,revision));
      return group && __registeredModel(app,group,Math.min(group.edge,cap));
    }
    // Inspect only the default native variant in this app. Still go through
    // the loader to obtain an independent claim (especially a texture handle).
    // A registry URL alone does not prove that an allocation is accounted for.
    function sharedAllocation(path,selection) {
      if (!gpuCache || !resident?.size || !selection.app || !selection.cap ||
          selection.bytes || typeof __playCanvasApps==='undefined') return false;
      const {app,device,cap,revision}=selection;
      let native;
      if (/\.glb$/i.test(path)) native=registeredModel(path,selection);
      else {
        const meta=metadata(path), dds=/\.dds$/i.test(path);
        if (!meta || !(dds || __rasterTypes.has(meta.mimeType || meta.mediaType))) return false;
        let limit=cap;
        if (dds) {
          const layout=__ddsLayouts.get(meta);
          if (layout?.revision!==revision || !device.extCompressedTextureS3TC) return false;
          const mip=layout.mips[__ddsFirstLevel(device,layout.mips,cap,false)];
          limit=Math.max(mip.w,mip.h);
        }
        const base=__textureBase(path,revision,dds);
        const entry=__registeredTexture(app,path,dds,meta,limit,base);
        if (!entry?.asset.loaded || entry.closed) return false;
        native=entry.asset.resource;
      }
      const group=native && resident.get(native);
      return !!group?.gpu && !group.retired;
    }
    function canDonate(path,hit,selection) {
      const old=hit.variant;
      return !compact && !memoryPressure && hit.resource?.type==='container' &&
        old.app===selection.app && old.device===selection.device && old.revision===selection.revision &&
        registeredModel(path,old)===hit.resource;
    }
    function freeReservation(e) {
      pendingWorldBytes-=e.reserved;
      e.reserved=0;
      if (typeof __backgroundLoads!=='undefined') __backgroundLoads.delete(e.controller.signal);
    }
    function loadZoneAsset(e) {
      if (e.controller.signal.aborted) throw new Error('Zone asset load cancelled.');
      const required=priority(e)===0;
      if (!required && prefetchPaused()) throw deferred;
      const selection=e.selection=variant(e.path,e.forecast);
      e.forecast=null;
      const hit=gpuCache?.peek(e.path);
      if (hit && (hit.refs || compatible(e.path,hit.variant,selection))) {
        e.cached=hit;
        return hit.resource;
      }
      e.cached=null;
      if (selection.cost===undefined) selection.bytes=customBytes(e.path);
      if (!required || hit) {
        // A stale container can supply PlayCanvas meshes and decoded pixels
        // until the replacement is retained. Reserve the full replacement
        // even if its parser might ultimately share part of that allocation.
        refreshEngineMemory();
        if (e.controller.signal.aborted) throw new Error('Zone asset load cancelled.');
        if (!required && prefetchPaused()) throw deferred;
        let cost;
        try {
          cost=sharedAllocation(e.path,selection) ? 0 :
            selection.cost ?? prefetchBytes(e.path,selection,selection.bytes);
        } catch (_e) { cost=Infinity; }
        const donate=hit && Number.isFinite(cost) && cost<=headroom() && canDonate(e.path,hit,selection);
        if (hit && !donate) {
          gpuCache.dispose(e.path);
          if (!required) refreshEngineMemory();
        }
        if (!required) {
          if (e.controller.signal.aborted) throw new Error('Zone asset load cancelled.');
          if (prefetchPaused()) throw deferred;
          if (!Number.isFinite(cost) || cost>headroom()) throw overBudget;
        }
        if (!required || donate) {
          pendingWorldBytes+=cost;
          e.reserved=cost;
        }
      }
      const rank=required ? 'required' : 'background';
      if (!required && typeof __trackPriority==='function') __trackPriority(e.controller,{priority:rank});
      return loadAsset(e.path,e.controller.signal,rank,selection.revision);
    }
    // The world queue already owns the one in-flight promise per path.
    // Retain synchronously at completion instead of queuing a second acquire.
    function finishRead(e,value) {
      freeReservation(e);
      if (gpuCache) {
        if ((e.cached && gpuCache.peek(e.path)!==e.cached) ||
            (value?.type==='container' && value.registry && value.loaded===false))
          throw Error('Cached asset was unloaded.');
        gpuCache.retain(e.path,value,{category:'gpu',bytes:e.selection.bytes,variant:e.selection});
      }
      let accepted=false;
      try {
        if (disposed || !e.owners.size || e.controller.signal.aborted)
          throw new Error('Zone asset load cancelled.');
        if (gpuCache) {
          const current=variant(e.path,e.selection);
          if (current!==e.selection && !compatible(e.path,e.selection,current)) {
            // A native first load may already have downscaled at decode.
            // Otherwise the same claim awaits its replacement, without ever
            // publishing the stale result to the destination.
            if (value?.type==='container' && registeredModel(e.path,current)===value) {
              gpuCache.peek(e.path).variant=current;
            } else {
              // An unstable revision callback must not trap the guest in
              // a microtask loop. Surface the failure through normal retry.
              e.reselections=(e.reselections || 0)+1;
              if (e.reselections>3) throw Error('Asset selection kept changing. Retry the zone.');
              e.forecast=current;
              throw deferred;
            }
          }
        }
        accepted=true;
        e.state='ready';
        readyAssets++;
        e.resolve();
      } finally {
        e.selection=e.cached=null;
        if (!accepted) safeRelease(e.path);
      }
    }
    function safeRelease(path) {
      if (gpuCache) gpuCache.release(path,{immediate:compact || memoryPressure});
      if (releaseAsset) { try { releaseAsset(path); } catch (_e) {} }
    }
    // One load and one ownership claim per path across all resident zones.
    // Aborted reads keep their concurrency slot until the loader settles.
    function priority(entry) {
      var target = records.get(targetZoneId), active = records.get(activeZoneId);
      if (target && entry.owners.has(target) &&
          (!target.optionalStarted || target.zone.requiredAssets.includes(entry.path))) return 0;
      if (active && entry.owners.has(active)) return 1;
      return 2;
    }
    function pump() {
      if (!queue.length) return;
      const paused=prefetchPaused();
      if (paused && !targetZoneId) return;
      while (!disposed && activeReads < (compact || memoryPressure ? 2 : 4) && queue.length) {
        // Preserve a free slot for a player changing direction. An already
        // queued neighbor is promoted when it becomes the destination.
        let index=0, rank=priority(queue[0]);
        for (let i=1;rank>0 && i<queue.length;i++) {
          const next=priority(queue[i]);
          if (next<rank) {index=i;rank=next;}
        }
        if (rank>0 && (paused || activeReads>=(compact ? 1 : 2))) break;
        var entry=queue.splice(index,1)[0];
        if (entry.state !== 'queued') continue;
        if (!entry.owners.size) {
          entry.state = 'failed'; if (assets.get(entry.path) === entry) assets.delete(entry.path);
          entry.reject(new Error('Zone asset load cancelled.')); continue;
        }
        entry.state = 'loading'; activeReads++;
        (function(e) {
          Promise.resolve().then(()=>loadZoneAsset(e)).then(value=>finishRead(e,value)).catch(function(error) {
            if (e.selection) {
              freeReservation(e);
              e.selection=e.cached=null;
            }
            if ((error===deferred || (error===overBudget && priority(e)===0)) && !e.controller.signal.aborted) {
              e.state='queued';
              queue.push(e);
              return;
            }
            e.state = 'failed';
            if (assets.get(e.path) === e) assets.delete(e.path);
            e.reject(error);
          }).finally(function() { activeReads--; pump(); });
        })(entry);
      }
    }
    function own(record, entry) {
      entry.owners.add(record);
      record.claims.set(entry.path,entry);
    }
    function claim(record,path,forecast) {
      if (disposed || record.cancelled) return Promise.reject(new Error('Zone load cancelled.'));
      var entry = assets.get(path);
      if (entry && entry.controller.signal.aborted) {
        // Never overlap a new acquisition with the abandoned load for this path.
        return entry.promise.catch(function() {}).then(function() { return claim(record, path); });
      }
      if (!entry) {
        var resolve, reject;
        var promise = new Promise(function(ok, bad) { resolve = ok; reject = bad; });
        entry = { path: path, state: 'queued', reserved:0, forecast, owners: new Set(), controller: new AbortController(),
          promise: promise, resolve: resolve, reject: reject };
        assets.set(path, entry); queue.push(entry);
      }
      own(record,entry);
      pump(); return entry.promise;
    }
    function releaseRecord(record) {
      if (record.cancelled) return;
      record.cancelled = true;
      if (records.get(record.zone.id) === record) records.delete(record.zone.id);
      record.claims.forEach(function(entry, path) {
        entry.owners.delete(record);
        if (entry.owners.size) return;
        if (entry.state === 'ready') {
          if (assets.get(path) === entry) {
            assets.delete(path);
            readyAssets--;
          }
          safeRelease(path);
        } else if (entry.state === 'queued') {
          entry.state = 'failed';
          if (assets.get(path) === entry) assets.delete(path);
          var index = queue.indexOf(entry); if (index >= 0) queue.splice(index, 1);
          entry.reject(new Error('Zone asset load cancelled.'));
        } else if (entry.state === 'loading') entry.controller.abort();
      });
      record.claims.clear();
    }
    function ensureZone(zone,plan) {
      var record=records.get(zone.id);
      if (record?.ready) return record;
      if (!record) {
        record={zone,claims:new Map(),cancelled:false,ready:false,optionalStarted:false,promise:null};
        records.set(zone.id,record);
      }
      const paths=zone.requiredAssets, jobs=[];
      // Protect shared reads and uploads before pruning their last owner.
      // Wait on shared work immediately so a failed read cancels siblings
      // even when its path is beyond the current worker window.
      if (assets.size) for (const path of paths) {
        const entry=assets.get(path);
        if (!entry || entry.controller.signal.aborted) continue;
        if (zone.id===targetZoneId && entry.state==='loading' && typeof __promote==='function')
          __promote(entry.controller);
        if (record.claims.has(path)) continue;
        own(record,entry);
        if (entry.state!=='ready') jobs.push(entry.promise);
      }
      if (record.loading && !record.stale) {
        // Promoting a neighbor can uncover reads started by a later prefetch.
        if (!jobs.length) return record;
        jobs.push(record.promise);
      } else {
        // A completed dependency can go stale while its siblings still load.
        // Join their work and revisit any missing path behind the cursor.
        if (record.loading) jobs.push(record.promise);
        record.stale=false;
        record.loading=true;
        // Bound new work independently of the shared priority queue.
        let cursor=0;
        async function worker(){
          while (cursor<paths.length && !record.cancelled && !record.stale && !disposed) {
            const path=paths[cursor++];
            if (!record.claims.has(path)) await claim(record,path,plan?.get(path));
          }
        }
        for (let i=0; i<(compact ? 2 : 4) && cursor<paths.length; i++) jobs.push(worker());
      }
      const ready=Promise.all(jobs).then(function() {
        if (record.cancelled || disposed || record.stale) throw new Error('Zone load cancelled.');
        // Only the latest set of dependencies can declare the zone ready.
        if (record.promise===ready) {
          record.loading=false;
          record.ready=true;
        }
        return zone;
      }).catch(function(error) { releaseRecord(record); throw error; });
      record.promise=ready;
      return record;
    }
    function loadOptional(record,paths,plan) {
      if (record.optionalStarted || record.cancelled) return;
      record.optionalStarted = true;
      void Promise.resolve().then(async function() {
        for (const path of paths) {
          if (disposed || record.cancelled) return;
          try { await claim(record,path,plan.get(path)); } catch (_e) {}
        }
      }).catch(function() {});
    }
    function emitZoneState(severity, note) {
      if (typeof opts.onStateChange === 'function') { try { opts.onStateChange(getZoneState()); } catch (_e) {} }
      emitSdkDiagnostic({ code: severity === 'error' ? 'asset_missing' : 'unknown_error', stage: 'stream',
        severity: severity || 'info', ...(activeZoneId ? { activeZoneId: activeZoneId } : {}), ...(note ? { safeNote: note } : {}) });
    }
    var predicted = null, recentExit = new Map();
    function neighborIds(zone) {
      return zone.neighbors.slice().sort(function(a,b) {
        return a === predicted ? -1 : b === predicted ? 1 : zonesById.get(b).priority - zonesById.get(a).priority;
      }).slice(0,maxPrefetch);
    }
    function predictNext(id) {
      var zone = zonesById.get(activeZoneId);
      if (disposed || targetZoneId || !zone || !maxPrefetch || (id !== null && zone.neighbors.indexOf(id) < 0)) return false;
      if (predicted !== id || (id && !records.has(id))) { predicted = id; retainActiveHorizon(); }
      return true;
    }
    function prune(keep) {
      records.forEach(function(record,id) { if (!keep.has(id)) releaseRecord(record); });
    }
    function textureBytes(pc,w,h,cap){
      const fit=__fitTexture(w,h,cap);
      return pc.TextureUtils.calcGpuSize(fit?.resizeWidth ?? w,fit?.resizeHeight ?? h,
        1,pc.PIXELFORMAT_RGBA8,true,false);
    }
    function customBytes(path) {
      if (typeof opts.gpuBytes!=='function') return;
      try {
        const n=Number(opts.gpuBytes(path));
        if (Number.isFinite(n) && n>0) return Math.ceil(n);
      } catch (_e) {}
    }
    function prefetchBytes(path,selection,bytes) {
      if (bytes) return bytes;
      const meta=metadata(path), type=meta?.mimeType || meta?.mediaType;
      const {app,device,cap,revision}=selection, pc=bindingFor(app)?.library;
      // Never substitute encoded file size for unknown GLB or DDS residency.
      if (/\.dds$/i.test(path)) {
        if (!device?.extCompressedTextureS3TC || !pc?.TextureUtils || !cap || !meta) return Infinity;
        let layout=__ddsLayouts.get(meta);
        if (layout?.revision!==revision) {
          if (!meta.dds) return Infinity;
          layout=__ddsLevels(pc,meta,meta.width,meta.height,meta.dds.mipCount,meta.dds.fourCC);
        }
        const first=__ddsFirstLevel(device,layout.mips,cap,false);
        return meta.byteLength-layout.mips[first].offset;
      }
      if (type==='model/gltf-binary' || /\.glb$/i.test(path)) {
        const layout=meta?.modelGpu;
        if (!layout) return Infinity;
        const sizes=layout.textureSizes;
        let total=layout.geometryBytes+(device?.isWebGPU===false ? 0 : layout.uint8Indices);
        if (sizes.length) {
          if (!pc?.TextureUtils || !cap) return Infinity;
          for (let i=0;i<sizes.length;i+=2) total+=textureBytes(pc,sizes[i],sizes[i+1],cap);
        }
        return total;
      }
      if (pc?.TextureUtils && cap && meta?.width>0 && meta.height>0 && __rasterTypes.has(type)) {
        return textureBytes(pc,meta.width,meta.height,cap);
      }
      return meta?.byteLength || 0;
    }
    function headroom() {
      return memoryBudget ? Math.max(0,Math.floor(memoryBudget*0.75)-workingBytes()-pendingWorldBytes) : Infinity;
    }
    function retainActiveHorizon(includeScenery=false) {
      const keep=new Set([activeZoneId,checkpointZoneId,targetZoneId]);
      const record=records.get(activeZoneId), active=record?.zone;
      if (!active || targetZoneId) { prune(keep); return; }
      const scenery=includeScenery && !record.optionalStarted && active.optionalAssets.length;
      if (!scenery && !(maxPrefetch && active.neighbors.length)) { prune(keep); return; }
      if (!memoryBudget) memoryBudget=detectCapabilities().workingSetBudgetBytes;
      refreshEngineMemory();
      // Admit complete neighbors first. Scenery uses only the remainder.
      // Probing a cached entry must not extend its lifetime or change the LRU.
      let remaining=headroom();
      const plan=new Map();
      function cost(path) {
        const entry=assets.get(path);
        if (entry?.state==='ready' || entry?.reserved) return 0;
        const known=plan.get(path);
        if (known) return known.admitted ? 0 : known.cost;
        try {
          const selection=variant(path), cached=gpuCache?.peek(path);
          if (cached && compatible(path,cached.variant,selection)) return 0;
          selection.bytes=customBytes(path);
          if (sharedAllocation(path,selection)) return 0;
          selection.cost=prefetchBytes(path,selection,selection.bytes);
          plan.set(path,selection);
          return selection.cost;
        } catch (_e) { return Infinity; }
      }
      if (!memoryPressure && maxPrefetch) for (const id of neighborIds(active)) {
        const zone=zonesById.get(id);
        let extra=0;
        for (const path of zone.requiredAssets) {
          extra+=cost(path);
          if (extra>remaining) break;
        }
        if (!Number.isFinite(extra) || extra>remaining) continue;
        remaining-=extra;
        for (const path of zone.requiredAssets) {
          const forecast=plan.get(path);
          if (forecast) forecast.admitted=true;
        }
        keep.add(id);
        ensureZone(zone,plan).promise.catch(function() {});
      }
      if (scenery) loadOptional(record,memoryPressure ? active.optionalAssets : active.optionalAssets.filter(path=>{
        const extra=cost(path);
        if (!Number.isFinite(extra) || extra>remaining) return false;
        remaining-=extra;
        return true;
      }),plan);
      prune(keep);
    }
    function transitionTo(rawZoneId) {
      if (disposed) return Promise.reject(new Error('World streamer has been disposed.'));
      var zone = zonesById.get(String(rawZoneId || '').trim());
      if (!zone) return Promise.reject(new Error('Unknown world zone.'));
      var seqId = ++transitionSeq;
      if (backgroundTimer!==null) {clearTimeout(backgroundTimer);backgroundTimer=null;}
      targetZoneId = zone.id; pausedOnError = false;
      // Claim the next zone before pruning so shared uploads stay live.
      refreshDestination(zone);
      var record = ensureZone(zone);
      prune(new Set([zone.id, activeZoneId, checkpointZoneId]));
      pump();
      emitZoneState('info');
      return record.promise.then(function() {
        if (disposed || seqId !== transitionSeq || record.cancelled) throw new Error('Zone transition cancelled.');
        // A previously ready zone can lose a required asset between the
        // transition request and this continuation. Leave it retryable.
        if (!record.ready) {
          targetZoneId=null;
          emitZoneState('info');
          throw new Error('Zone asset was unloaded during transition.');
        }
        var previous = zonesById.get(activeZoneId);
        if (previous && previous.neighbors.indexOf(zone.id) >= 0) recentExit.set(previous.id,zone.id);
        activeZoneId = zone.id; targetZoneId = null; predicted = recentExit.get(zone.id) || null;
        // Let the caller display the playable scene before optional work.
        backgroundTimer=setTimeout(function(){
          backgroundTimer=null;
          if (disposed || seqId!==transitionSeq || record.cancelled) return;
          retainActiveHorizon(true);
          pump();
        },16);
        emitZoneState('info');
        return zone;
      }, function(error) {
        if (disposed || seqId !== transitionSeq) throw error;
        pausedOnError = true; targetZoneId = null; retainActiveHorizon(true);
        pump();
        emitZoneState('error', 'Failed to load required zone resources.');
        if (typeof opts.onZoneError === 'function') { try { opts.onZoneError(zone.id,error); } catch (_e) {} }
        throw error;
      });
    }
    function pinCheckpoint(rawZoneId) {
      if (disposed) return null;
      var id = rawZoneId ? String(rawZoneId).trim() : null;
      if (id && (!records.has(id) || !records.get(id).ready)) throw new Error('Checkpoint zone must be loaded.');
      checkpointZoneId = id; retainActiveHorizon(); return id;
    }
    function canReleaseZone(rawZoneId) {
      var id = String(rawZoneId || '').trim();
      return records.has(id) && id !== activeZoneId && id !== checkpointZoneId && id !== targetZoneId;
    }
    function releaseZone(rawZoneId) {
      if (!canReleaseZone(rawZoneId)) return false;
      releaseRecord(records.get(String(rawZoneId).trim())); return true;
    }
    function onPressure(active) {
      // Never evict an active, checkpoint or destination zone. Prefetch
      // resumes on a later prediction/transition, avoiding a reload cycle.
      if (disposed) return;
      if (active) prune(new Set([activeZoneId,checkpointZoneId,targetZoneId]));
      // Resume already queued scenery after recovery. Do not immediately
      // restart evicted neighbors and trigger another memory spike.
      pump();
    }
    function getZoneResource(path) {
      var entry=assets.get(path);
      return gpuCache && entry?.state==='ready' ? gpuCache.get(path) : null;
    }
    memoryObservers.add(onPressure);
    backgroundObservers.add(pump);
    function getZoneState() {
      var loaded = [], loading = [];
      records.forEach(function(record,id) {
        if (record.ready) loaded.push(id);
        else if (record.loading) loading.push(id);
      });
      return { activeZoneId: activeZoneId, checkpointZoneId: checkpointZoneId, targetZoneId: targetZoneId,
        loadedZones: loaded, loadingZones: loading, pausedOnError: pausedOnError, prefetchPaused: prefetchPaused(),
        compactMode: !!compact, activeReads: activeReads, queuedReads: queue.length,
        residentAssets: readyAssets, gpuBytes: gpuCache ? gpuCache.trackedBytes : null };
    }
    function dispose() {
      if (disposed) return;
      disposed = true; transitionSeq++;
      if (typeof untrack==='function') untrack();
      memoryObservers.delete(onPressure);
      backgroundObservers.delete(pump);
      if (backgroundTimer!==null) clearTimeout(backgroundTimer);
      records.forEach(releaseRecord); records.clear(); queue.length = 0;
      if (gpuCache) gpuCache.disposeAll();
      recentExit.clear();
      activeZoneId = null; checkpointZoneId = null; targetZoneId = null;
    }
    const untrack=registerGlobalCleanup?.(dispose);
    return Object.freeze({ transitionTo: transitionTo, predictNext: predictNext, pinCheckpoint: pinCheckpoint, canReleaseZone: canReleaseZone,
      releaseZone: releaseZone, getZoneState: getZoneState, getResource: getZoneResource, dispose: dispose });
  }
`;
