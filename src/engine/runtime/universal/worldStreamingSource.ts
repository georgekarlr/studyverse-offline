// Embedded in the guest SDK alongside its shared resource tracker and pressure observers.
export const WORLD_STREAMING_SOURCE = String.raw`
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
    // The tracker can defer dispatch by a microtask. Return that work to
    // the same queue if a pause intervenes, preserving owners and priority.
    const deferred=Symbol();
    function loadZoneAsset(e) {
      function load() {
        if (e.controller.signal.aborted) throw new Error('Zone asset load cancelled.');
        const required=priority(e)===0;
        if (!required && prefetchPaused()) throw deferred;
        return loadAsset(e.path, e.controller.signal, required ? 'required' : 'background');
      }
      if (!gpuCache) return load();
      var bytes=typeof opts.gpuBytes==='function' ? opts.gpuBytes(e.path) : undefined;
      return gpuCache.acquire(e.path,load,{category:'gpu',bytes:bytes});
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
          Promise.resolve().then(function() {
            if (e.controller.signal.aborted) throw new Error('Zone asset load cancelled.');
            return loadZoneAsset(e);
          }).then(function(value) {
            if (disposed || !e.owners.size || e.controller.signal.aborted || (gpuCache && gpuCache.get(e.path)!==value)) {
              e.state='failed';
              safeRelease(e.path);
              if (assets.get(e.path) === e) assets.delete(e.path);
              e.reject(new Error('Zone asset load cancelled.'));
            } else {
              e.state='ready';
              readyAssets++;
              e.resolve();
            }
          }, function(error) {
            if (error===deferred && !e.controller.signal.aborted) {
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
    function claim(record, path) {
      if (disposed || record.cancelled) return Promise.reject(new Error('Zone load cancelled.'));
      var entry = assets.get(path);
      if (entry && entry.controller.signal.aborted) {
        // Never overlap a new acquisition with the abandoned load for this path.
        return entry.promise.catch(function() {}).then(function() { return claim(record, path); });
      }
      if (!entry) {
        var resolve, reject;
        var promise = new Promise(function(ok, bad) { resolve = ok; reject = bad; });
        entry = { path: path, state: 'queued', owners: new Set(), controller: new AbortController(),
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
    function ensureZone(zone) {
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
        if (!entry || entry.controller.signal.aborted || record.claims.has(path)) continue;
        own(record,entry);
        if (entry.state!=='ready') jobs.push(entry.promise);
      }
      if (record.loading) {
        // Promoting a neighbor can uncover reads started by a later prefetch.
        if (!jobs.length) return record;
        jobs.push(record.promise);
      } else {
        record.stale=false;
        record.loading=true;
        // Bound new work independently of the shared priority queue.
        let cursor=0;
        async function worker(){
          while (cursor<paths.length && !record.cancelled && !record.stale && !disposed) {
            const path=paths[cursor++];
            if (!record.claims.has(path)) await claim(record,path);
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
    function loadOptional(record) {
      if (record.optionalStarted || record.cancelled) return;
      record.optionalStarted = true;
      void Promise.resolve().then(async function() {
        for (var j = 0; j < record.zone.optionalAssets.length; j++) {
          if (disposed || record.cancelled) return;
          try { await claim(record, record.zone.optionalAssets[j]); } catch (_e) {}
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
    function prefetchBytes(path){
      let bytes;
      try {bytes=Number(opts.gpuBytes?.(path));} catch (_e) {}
      if (Number.isFinite(bytes) && bytes>0) return bytes;
      const meta=window.StudyVerseAssets?.getMetadata(path);
      const app=opts.app || soleApp(),pc=bindingFor(app)?.library;
      const type=meta?.mimeType || meta?.mediaType;
      // A compressed transfer says nothing about resident model memory.
      // An unknown model can still be requested explicitly.
      if (type==='model/gltf-binary' || /\.glb$/i.test(path)) {
        const layout=meta?.modelGpu;
        if (!layout) return Infinity;
        const sizes=layout.textureSizes,device=app?.graphicsDevice;
        let total=layout.geometryBytes+(device?.isWebGPU===false ? 0 : layout.uint8Indices);
        if (sizes.length) {
          if (!pc?.TextureUtils || typeof __textureLimit==='undefined') return Infinity;
          const cap=Math.min(device.maxTextureSize,__textureLimit());
          for (let i=0;i<sizes.length;i+=2) total+=textureBytes(pc,sizes[i],sizes[i+1],cap);
        }
        return total;
      }
      if (pc?.TextureUtils && meta?.width>0 && meta.height>0 &&
          typeof __rasterTypes!=='undefined' && __rasterTypes.has(type)) {
        return textureBytes(pc,meta.width,meta.height,Math.min(app.graphicsDevice.maxTextureSize,__textureLimit()));
      }
      return meta?.byteLength || 0;
    }
    function retainActiveHorizon() {
      var keep = new Set([activeZoneId, checkpointZoneId, targetZoneId]);
      var active = zonesById.get(activeZoneId);
      // Refresh between zones too. A newly uploaded scene may have no FPS
      // sample yet. Device counters require no synchronous GPU readback.
      if (active && !targetZoneId && maxPrefetch && active.neighbors.length) {
        refreshEngineMemory();
      }
      var neighbors = active && !memoryPressure && !targetZoneId ? neighborIds(active) : [];
      // Reserve headroom for the next visible frame. Count a shared path once.
      // Estimates only govern speculative loads, never a requested transition.
      if (memoryBudget && neighbors.length && (gpuCache || engineBindings.size)) {
        var remaining=Math.max(0,Math.floor(memoryBudget*0.75)-workingBytes());
        var reserved=new Set();
        neighbors=neighbors.filter(function(id) {
          var paths=zonesById.get(id).requiredAssets, extra=0;
          for (var path of paths) {
            if (reserved.has(path) || assets.get(path)?.state==='ready') continue;
            try {extra+=prefetchBytes(path);} catch (_e) {return false;}
          }
          if (extra>remaining) return false;
          remaining-=extra;
          paths.forEach(function(path){reserved.add(path);});
          return true;
        });
      }
      neighbors.forEach(function(id) { keep.add(id); });
      neighbors.forEach(function(id) {
        var record = ensureZone(zonesById.get(id));
        record.promise.catch(function() {});
      });
      prune(keep);
    }
    function transitionTo(rawZoneId) {
      if (disposed) return Promise.reject(new Error('World streamer has been disposed.'));
      var zone = zonesById.get(String(rawZoneId || '').trim());
      if (!zone) return Promise.reject(new Error('Unknown world zone.'));
      var seqId = ++transitionSeq;
      if (backgroundTimer!==null) {clearTimeout(backgroundTimer);backgroundTimer=null;}
      targetZoneId = zone.id; pausedOnError = false;
      // Claim the next zone before pruning; any already prefetched record is reused.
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
          loadOptional(record);
          retainActiveHorizon();
          pump();
        },16);
        emitZoneState('info');
        return zone;
      }, function(error) {
        if (disposed || seqId !== transitionSeq) throw error;
        pausedOnError = true; targetZoneId = null; retainActiveHorizon();
        var active = records.get(activeZoneId);
        if (active) loadOptional(active);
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
