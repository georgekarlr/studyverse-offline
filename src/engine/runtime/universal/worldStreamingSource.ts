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
    const compact=workingSetLimit()<=64*1024*1024;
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
    let readyAssets=0, liveKey=0;
    var gpuCache=opts.manageGpuAssets===true && !releaseAsset ? resourceTracker(null,retireAsset) : null;
    function forgetClaim(record,path) {
      record.claims.delete(path);
      if (record.zone.requiredAssets.includes(path)) {
        record.ready=false;
        record.stale=true;
      } else record.optionalStarted=false;
    }
    function retireAsset(key) {
      const entry=assets.get(key);
      if (entry?.state!=='ready') return;
      assets.delete(key);
      readyAssets--;
      // Native unload invalidates this variant alone, including its aliases.
      for (const record of entry.owners) forgetClaim(record,entry.path);
    }
    function prefetchPaused() {
      return memoryPressure || gameplayPaused || pageHidden ||
        bindingFor(opts.app)?.idle===true;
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
    function imageEdge(meta) {
      const measured=typeof __textureSizes!=='undefined' && __textureSizes.get(meta);
      return Math.max(meta.width||0,meta.height||0,measured||0);
    }
    function compatible(path,old,next) {
      if (old.device!==next.device || old.app!==next.app || old.revision!==next.revision) return false;
      if (old.cap===next.cap) return true;
      if (/\.ktx2$/i.test(path)) {
        if (typeof __ktxLayout!=='function') return false;
        const layout=__ktxLayout(next.device,metadata(path),next.cap);
        return !!layout && layout.first===__ktxLayout(old.device,metadata(path),old.cap)?.first;
      }
      const meta=metadata(path), type=meta?.mimeType || meta?.mediaType;
      if (/\.dds$/i.test(path)) {
        const levels=meta && typeof __ddsLayouts!=='undefined' && __ddsLayouts.get(meta)?.mips;
        try {
          return !!levels && __ddsFirstLevel(next.device,levels,old.cap,false)===__ddsFirstLevel(next.device,levels,next.cap,false);
        } catch (_e) { return false; }
      }
      if (meta?.modelGpu) {
        const limit=Math.min(old.cap,next.cap);
        return meta.modelGpu.images.every(image=>!image.samplers || (image.width<=limit && image.height<=limit));
      }
      if (type==='model/gltf-binary' || /\.glb$/i.test(path)) return false;
      if (typeof __rasterTypes==='undefined' || !__rasterTypes.has(type)) return true;
      const edge=imageEdge(meta);
      return !!edge && __sameTextureSize(edge,old.cap,next.cap);
    }
    // Path is a lookup hint. Only a matching application, revision and
    // effective size can supply a live claim. In-flight work reselects on finish.
    function matches(entry,selection) {
      return compatible(entry.path,gpuCache.peek(entry.key).variant,selection);
    }
    function stillCurrent(entry) {
      try { return matches(entry,variant(entry.path)); }
      catch (_e) { return false; } // Resolve a failing revision through the queued load.
    }
    function findClaim(path,forecast,create=false) {
      const entry=assets.get(path);
      if (!gpuCache || (entry && entry.state!=='ready')) return entry;
      const current=liveKey && records.get(activeZoneId)?.claims.get(path);
      const pinned=liveKey && records.get(checkpointZoneId)?.claims.get(path);
      if (!entry && !current && !pinned) return;
      try {
        const selection=variant(path,forecast);
        if (entry && matches(entry,selection)) return entry;
        if (current?.state==='ready' && current!==entry && matches(current,selection)) return current;
        if (pinned?.state==='ready' && pinned!==entry && matches(pinned,selection)) return pinned;
      } catch (_e) { /* Let the queued load report a failing revision. */ }
      if (create && entry) {
        // Keep older owners alive under an internal key until their final
        // release. Colons are forbidden in zone paths, so keys cannot collide.
        entry.key=':'+(++liveKey);
        gpuCache.moveLive(path,entry.key);
        assets.delete(path);
        assets.set(entry.key,entry);
      }
    }
    function refreshDestination(zone) {
      const record=records.get(zone.id);
      if (!gpuCache || !record || zone.id===activeZoneId || zone.id===checkpointZoneId) return;
      // Drop only this destination's stale claims. Other zones can still
      // be displaying the previous version while the replacement loads.
      for (const [path,entry] of record.claims) {
        if (entry.state!=='ready' || stillCurrent(entry)) continue;
        forgetClaim(record,path);
        releaseClaim(record,entry);
      }
    }
    function registeredModel(path,selection) {
      if (!selection.app || typeof __engineAssetUrl!=='function') return;
      const {app,revision,cap}=selection, base=__engineAssetUrl(path,revision);
      if (metadata(path)?.modelGpu?.images.length===0) {
        const asset=app.assets.getByUrl(base);
        return asset?.loaded && asset.resource ? asset : undefined;
      }
      const group=__playCanvasApps.get(app)?.modelGroups?.get(base);
      return group && __registeredModel(app,group,Math.min(group.edge,cap));
    }
    // Resolve the same registry entry for prefetch, donation and publication.
    // A pending DDS header has no texture URL until its first level is known.
    function registeredTexture(path,selection,loading) {
      const {app,device,cap,revision}=selection;
      if (!app || typeof __registeredTexture!=='function') return;
      const meta=metadata(path);
      if (/\.dds$/i.test(path)) {
        if (!device?.extCompressedTextureS3TC || typeof __ddsLayouts==='undefined') return;
        const layout=__ddsLayouts.get(meta), base=__textureBase(path,revision,true);
        if (layout?.revision!==revision) return loading?.get(base+'/'+cap);
        const mip=layout.mips[__ddsFirstLevel(device,layout.mips,cap,false)];
        return __registeredTexture(app,path,true,meta,Math.max(mip.w,mip.h),base);
      }
      if (/\.ktx2$/i.test(path) && typeof __ktxLayout==='function') {
        const layout=__ktxLayout(device,meta,cap);
        if (layout) return __registeredTexture(app,path,true,meta,layout.edge,__textureBase(path,revision,false));
        return;
      }
      if (meta && __rasterTypes.has(meta.mimeType || meta.mediaType))
        return __registeredTexture(app,path,false,meta,cap,__textureBase(path,revision,false));
    }
    // Follow the registered job's priority token. Only an actual native
    // load with a matching world reservation can reduce the pending charge.
    function pendingAllocation(job,path,selection) {
      if (!job || job.discard || job.controller.signal.aborted) return;
      const ticket=__loadContexts.get(job.controller.signal)?.reservation;
      if (ticket?.bytes && ticket.path===path && compatible(path,ticket.selection,selection)) return ticket;
    }
    function sharedAllocation(path,selection) {
      if (!gpuCache || !(resident?.size || pendingWorldBytes) || !selection.app || !selection.cap ||
          selection.bytes || typeof __playCanvasApps==='undefined') return false;
      const {app,cap,revision}=selection;
      const state=__playCanvasApps.get(app);
      if (!state) return false;
      let native;
      if (/\.glb$/i.test(path)) {
        native=registeredModel(path,selection);
        if (!native && pendingWorldBytes && typeof __engineAssetUrl==='function') {
          const base=__engineAssetUrl(path,revision), group=state.modelGroups?.get(base);
          const url=group ? __modelVariantUrl(base,group,cap) : base;
          return pendingAllocation(state.loading.get(url),path,selection);
        }
      } else {
        const entry=registeredTexture(path,selection,state.loading);
        if (!entry || entry.closed) return false;
        if (!entry.asset?.loaded) return pendingAllocation(entry,path,selection);
        native=entry.asset.resource;
      }
      const group=native && resident.get(native);
      return !!group?.gpu && !group.retired;
    }
    function canDonate(path,hit,selection) {
      const old=hit.variant;
      if (compact || memoryPressure || old.app!==selection.app || old.device!==selection.device ||
          old.revision!==selection.revision) return false;
      if (hit.resource?.type==='container') return registeredModel(path,old)===hit.resource;
      const texture=hit.resource?.texture;
      if (!texture || /\.ktx2$/i.test(path)) return false;
      const dds=/\.dds$/i.test(path);
      if (old.cap<=selection.cap && !dds) return false;
      if (registeredTexture(path,old)?.asset.resource!==texture) return false;
      if (dds) return old.cap>selection.cap || (!__inlineAssetStore.has(path) && !__preferWholeDds(path,selection));
      const meta=metadata(path),edge=imageEdge(meta);
      return edge>selection.cap && edge<=old.cap;
    }
    function freeReservation(e,published=false) {
      if (e.donorKey) {
        gpuCache.dispose(e.donorKey);
        e.donorKey=null;
      }
      const ticket=e.reservation;
      if (ticket) {
        // One settlement can transfer the charge to the resident ledger.
        // A cancelled caller alone cannot release another world's budget.
        if (--ticket.users===0 || published) {
          pendingWorldBytes-=ticket.bytes;
          ticket.bytes=0;
        }
        e.reservation=null;
      }
      if (typeof __loadContexts!=='undefined') __loadContexts.delete(e.controller.signal);
    }
    function loadZoneAsset(e) {
      if (e.controller.signal.aborted) throw new Error('Zone asset load cancelled.');
      const required=priority(e)===0;
      if (!required && prefetchPaused()) throw deferred;
      const selection=e.selection=variant(e.path,e.forecast);
      e.forecast=null;
      const hit=gpuCache?.peek(e.path);
      if (hit && compatible(e.path,hit.variant,selection)) {
        e.cached=hit;
        return hit.resource;
      }
      e.cached=null;
      if (selection.cost===undefined) selection.bytes=customBytes(e.path);
      // Travel is never gated by the speculative budget. Account for its
      // pending allocations before another world can spend the same space.
      // Only speculative work and potential donors need a fresh VRAM sample.
      if (!required || hit) {
        refreshEngineMemory();
        if (e.controller.signal.aborted) throw new Error('Zone asset load cancelled.');
        if (!required && prefetchPaused()) throw deferred;
      }
      let cost,shared,credit;
      try {
        shared=sharedAllocation(e.path,selection);
        cost=shared ? 0 : selection.cost ?? estimateBytes(e.path,selection);
        // Queued assets may outlive the donor seen during planning. Only
        // the verified full estimate is stable across the wait.
        if (cost>0 && Number.isFinite(cost)) credit=modelCredit(e.path,selection);
        if (credit) cost-=credit.bytes;
      } catch (_e) { cost=Infinity; }
      if (hit && !(Number.isFinite(cost) && cost<=headroom() && canDonate(e.path,hit,selection))) {
        if (credit && credit.asset===hit.resource) {
          cost+=credit.bytes;
          credit=null;
        }
        gpuCache.dispose(e.path);
        if (!required) refreshEngineMemory();
      }
      if (!required) {
        if (e.controller.signal.aborted) throw new Error('Zone asset load cancelled.');
        if (prefetchPaused()) throw deferred;
        if (!Number.isFinite(cost) || cost>headroom()) throw overBudget;
      }
      if (credit) {
        // Keep the counted parts alive during asynchronous parsing, even
        // if another world releases its claim or idle trimming runs.
        e.donorKey=':donor:'+e.path;
        gpuCache.retain(e.donorKey,credit.asset,{category:'gpu'});
      }
      if (shared?.bytes) {
        shared.users++;
        e.reservation=shared;
      } else if (cost>0) {
        // Unknown required GLB/DDS costs temporarily leave no room for
        // speculation. Never put Infinity into a subtractable counter.
        const bytes=Number.isSafeInteger(cost) ? cost : workingSetLimit();
        pendingWorldBytes+=bytes;
        e.reservation={path:e.path,selection,bytes,users:1};
      }
      const rank=required ? 'required' : 'background';
      const nativeReservation=gpuCache && !selection.bytes && e.reservation;
      if ((!required || nativeReservation) && typeof __trackPriority==='function')
        __trackPriority(e.controller,{priority:rank},nativeReservation);
      return loadAsset(e.path,e.controller.signal,rank,selection.revision);
    }
    // The world queue already owns the one in-flight promise per path.
    // Retain synchronously at completion instead of queuing a second acquire.
    function finishRead(e,value) {
      if (gpuCache) {
        if ((e.cached && gpuCache.peek(e.path)!==e.cached) ||
            (value?.type==='container' && value.registry && value.loaded===false))
          throw Error('Cached asset was unloaded.');
        gpuCache.retain(e.path,value,{category:'gpu',bytes:e.selection.bytes,variant:e.selection});
      }
      freeReservation(e,true);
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
            if ((value?.type==='container' && registeredModel(e.path,current)===value) ||
                (value?.texture && registeredTexture(e.path,current)?.asset.resource===value.texture)) {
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
    function safeRelease(path,obsolete=false) {
      if (gpuCache) gpuCache.release(path,{immediate:obsolete || compact || memoryPressure});
      if (releaseAsset) { try { releaseAsset(path); } catch (_e) {} }
    }
    // One load and ownership claim per compatible variant across zones.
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
      var entry = findClaim(path,forecast,true);
      if (entry && entry.controller.signal.aborted) {
        // Never overlap a new acquisition with the abandoned load for this path.
        return entry.promise.catch(function() {}).then(function() { return claim(record, path); });
      }
      if (!entry) {
        var resolve, reject;
        var promise = new Promise(function(ok, bad) { resolve = ok; reject = bad; });
        entry = { path, key:path, state: 'queued', forecast, owners: new Set(), controller: new AbortController(),
          promise: promise, resolve: resolve, reject: reject };
        assets.set(path, entry); queue.push(entry);
      }
      own(record,entry);
      pump(); return entry.promise;
    }
    function releaseClaim(record,entry) {
      entry.owners.delete(record);
      if (entry.owners.size) return;
      if (entry.state==='ready') {
        assets.delete(entry.key);
        readyAssets--;
        safeRelease(entry.key,entry.key!==entry.path);
      } else if (entry.state==='queued') {
        entry.state='failed';
        assets.delete(entry.key);
        const index=queue.indexOf(entry);
        if (index>=0) queue.splice(index,1);
        entry.reject(new Error('Zone asset load cancelled.'));
      } else if (entry.state==='loading') entry.controller.abort();
    }
    function releaseRecord(record) {
      if (record.cancelled) return;
      record.cancelled = true;
      if (records.get(record.zone.id) === record) records.delete(record.zone.id);
      for (const entry of record.claims.values()) releaseClaim(record,entry);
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
        const entry=record.claims.get(path) || findClaim(path,plan?.get(path));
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
      // Take compatible outgoing scenery before the final compact prune.
      if (compact && gpuCache && records.size>1) for (const path of paths) {
        const entry=findClaim(path,plan.get(path));
        if (entry?.state==='ready') own(record,entry);
      }
      void Promise.resolve().then(async function() {
        for (const path of paths) {
          if (disposed || record.cancelled) return;
          if (record.claims.has(path)) continue;
          try { await claim(record,path,plan.get(path)); } catch (_e) {}
        }
      }).catch(function() {});
    }
    function emitZoneState(severity, note) {
      if (typeof opts.onStateChange === 'function') { try { opts.onStateChange(getZoneState()); } catch (_e) {} }
      if (severity==='info' && !frameReports) return;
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
    function textureBytes(pc,w,h,cap,mipmaps=true){
      const fit=__fitTexture(w,h,cap);
      return pc.TextureUtils.calcGpuSize(fit?.resizeWidth ?? w,fit?.resizeHeight ?? h,
        1,pc.PIXELFORMAT_RGBA8,mipmaps,false);
    }
    function customBytes(path) {
      if (typeof opts.gpuBytes!=='function') return;
      try {
        const n=Number(opts.gpuBytes(path));
        if (Number.isFinite(n) && n>0) return Math.ceil(n);
      } catch (_e) {}
    }
    function geometryBytes(layout,device) {
      return layout.geometryBytes+(device?.isWebGPU===false ? 0 : layout.uint8Indices);
    }
    // The loader borrows rigid meshes from the first live container. Its
    // original-size images can also supply individual, unchanged samplers.
    // Only discount objects already charged to this resident allocation.
    function modelCredit(path,selection) {
      if (!gpuCache || !resident?.size || compact || memoryPressure || selection.bytes ||
          !/\.glb$/i.test(path) || typeof __modelMeshPlan!=='function') return;
      const {app,device,revision,cap}=selection;
      if (!app || device?.contextLost || app.graphicsDevice!==device) return;
      const base=__engineAssetUrl(path,revision);
      const group=__playCanvasApps.get(app)?.modelGroups?.get(base);
      if (!group?.live.size) return;
      const layout=metadata(path)?.modelGpu;
      if (!layout || group.layout!==layout.images) return;
      const asset=__registeredModel(app,group,group.live.keys().next().value);
      const account=asset && resident.get(asset);
      if (!account?.gpu || account.retired || !account.parts) return;
      const parts=account.parts;
      let bytes=__modelMeshPlan(asset,parts) ? geometryBytes(layout,device) : 0;
      for (const image of layout.images) {
        if (!image.samplers) continue;
        const source=group.images?.get(image.source);
        if (!source?.samplers || source.edge>cap) continue;
        let remaining=image.samplers;
        for (const key of source.samplers.keys()) {
          const owner=__modelSampler(source,key,device);
          if (!owner || !parts.has(owner.texture)) continue;
          bytes+=parts.get(owner.texture);
          if (!--remaining) break;
        }
      }
      if (bytes>0) return {asset,bytes};
    }
    function estimateBytes(path,selection) {
      if (selection.bytes) return selection.bytes;
      const meta=metadata(path), type=meta?.mimeType || meta?.mediaType;
      const {app,device,cap,revision}=selection, pc=bindingFor(app)?.library;
      // Encoded byte lengths do not describe texture residency.
      if (/\.ktx2$/i.test(path)) {
        if (!device || typeof __ktxLayout!=='function') return Infinity;
        return __ktxLayout(device,meta,cap)?.gpuBytes ?? Infinity;
      }
      if (/\.dds$/i.test(path)) {
        if (typeof __ddsLayouts==='undefined' || !device?.extCompressedTextureS3TC || !pc?.TextureUtils || !cap || !meta) return Infinity;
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
        let total=geometryBytes(layout,device);
        for (const image of layout.images) {
          if (!image.samplers) continue;
          if (!pc?.TextureUtils || !cap) return Infinity;
          total+=image.samplers*textureBytes(pc,image.width,image.height,cap,image.mipmaps);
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
      if (!memoryBudget) memoryBudget=workingSetLimit();
      const neighbors=maxPrefetch ? neighborIds(active) : [];
      // Compact mode has at most one candidate. Release outgoing allocations
      // before sampling VRAM, but leave shared claims for ensureZone to take.
      if (compact && gpuCache && records.size>1) {
        const next=zonesById.get(neighbors[0]);
        let needed;
        for (const [id,old] of records) {
          if (keep.has(id)) continue;
          if (id===next?.id) { refreshDestination(next); continue; }
          if (!needed) {
            needed=new Set(next?.requiredAssets);
            if (scenery) for (const path of active.optionalAssets) needed.add(path);
          }
          for (const [path,entry] of old.claims) {
            if (entry.state!=='ready' || (needed.has(path) && stillCurrent(entry))) continue;
            old.claims.delete(path);
            releaseClaim(old,entry);
          }
        }
      }
      refreshEngineMemory();
      // Admit complete neighbors first. Scenery uses only the remainder.
      // Probing a cached entry must not extend its lifetime or change the LRU.
      let remaining=headroom();
      const plan=new Map();
      function cost(path) {
        const entry=assets.get(path);
        if (entry?.reservation || (!gpuCache && entry?.state==='ready')) return 0;
        const known=plan.get(path);
        if (known) return known.admitted ? 0 : known.extra;
        try {
          const selection=variant(path), cached=gpuCache?.peek(path);
          if (cached && compatible(path,cached.variant,selection)) return 0;
          selection.bytes=customBytes(path);
          if (sharedAllocation(path,selection)) return 0;
          selection.cost=estimateBytes(path,selection);
          selection.extra=selection.cost-(modelCredit(path,selection)?.bytes || 0);
          plan.set(path,selection);
          return selection.extra;
        } catch (_e) { return Infinity; }
      }
      if (!memoryPressure) for (const id of neighbors) {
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
      if (!gpuCache) return null;
      let entry=assets.get(path);
      if (liveKey) {
        const current=records.get(activeZoneId);
        // A missing required asset must not silently fall back to an older
        // checkpoint or a newly prefetched version after native unload.
        if (current?.stale && current.zone.requiredAssets.includes(path) && !current.claims.has(path)) return null;
        entry=current?.claims.get(path) || entry || records.get(checkpointZoneId)?.claims.get(path);
      }
      return entry?.state==='ready' ? gpuCache.get(entry.key) : null;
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
