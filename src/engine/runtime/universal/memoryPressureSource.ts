// Shared by resource trackers within one isolated game. No browser memory
// sampling or global cross-game cache. Only the last owner can destroy a handle.
export const MEMORY_PRESSURE_SOURCE = String.raw`
  var resident = new Map(), memoryObservers = new Set();
  var trackedBytes = 0, memoryBudget = 0, memoryPressure = false;
  // The engine counts submitted GPU resources. Trackers can describe the
  // same allocations, so take the larger GPU estimate, plus non-GPU bytes.
  var engineBytes=0, trackedGpu=0, trackedDecoded=0;
  function workingBytes(){
    return trackedBytes-trackedGpu+Math.max(engineBytes,trackedGpu);
  }
  function sampleEngineMemory(binding,bytes){
    if (memoryStopped || !Number.isSafeInteger(bytes) || bytes<0 || (binding.bytes||0)===bytes) return;
    if (!memoryBudget && bytes) memoryBudget=detectCapabilities(binding.app.graphicsDevice).workingSetBudgetBytes;
    engineBytes+=bytes-(binding.bytes||0);
    binding.bytes=bytes;
    if (!memoryBudget) return;
    const total=workingBytes();
    if (total>=memoryBudget*.9 || memoryPressure && total<=memoryBudget*.75) {
      setPressure(total>=memoryBudget*.9);
      if (memoryPressure && resident.size) requestSweep(100);
    }
  }
  var gpuEvictions = 0, gpuEvictedBytes = 0;
  var sweepTimer = null, sweepDue = Infinity, reportTimer = null, memoryStopped = false;
  var idleGpuMs = 30000;
  function memoryNow() {
    return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  }
  function memoryMetrics() {
    return memoryBudget ? {
      trackedBytes:trackedBytes, resourceBudgetBytes:memoryBudget, memoryPressure:memoryPressure,
      gpuEvictions:gpuEvictions, gpuEvictedBytes:gpuEvictedBytes
    } : {};
  }
  function notifyMemory() {
    if (memoryStopped || reportTimer!==null || typeof setTimeout!=='function') return;
    reportTimer=setTimeout(function(){
      reportTimer=null;
      if (!memoryStopped) emitSdkDiagnostic({stage:'render',severity:'info',code:'unknown_error',metrics:frameResources()});
    },1100);
  }
  function requestSweep(delay) {
    if (memoryStopped || !memoryBudget || typeof setTimeout!=='function') return;
    var due=memoryNow()+delay;
    if (sweepDue<=due) return;
    if (sweepTimer!==null) clearTimeout(sweepTimer);
    sweepDue=due;
    sweepTimer=setTimeout(function(){
      sweepDue=Infinity; sweepTimer=null;
      sweepMemory(typeof document!=='undefined' && document.hidden);
    },delay);
  }
  function memoryChanged() {
    if (memoryPressure || workingBytes()>=memoryBudget*0.9) requestSweep(100);
    notifyMemory();
  }
  // Texture handles have independent release callbacks but point at one
  // native allocation. Plain numeric keys are only unique within a context.
  function nativeAllocation(resource){
    const texture=resource?.texture;
    if (texture && typeof texture==='object' && typeof resource.dispose==='function' && 'gpuSize' in texture)
      return texture;
    if (resource?.type==='texture' && resource.resource && typeof resource.unload==='function')
      return resource.resource;
    return resource;
  }
  function allocationSize(resource,native){
    return resource?.gpuBytes ?? native?.gpuSize ?? native?.numBytes ?? native?.byteSize ??
      native?.format?.byteSize ?? resource?.userData?.studyVerseBytes;
  }
  function registeredResource(resource){
    const native=nativeAllocation(resource);
    return resident.has(resource) || resident.get(native)?.handles?.has(resource);
  }
  // One subscription per allocation, shared by every alias and tracker.
  // Native unload owns destruction. Only forget our references and totals.
  function watchAsset(group,asset) {
    function retired(){
      if (group.retired) return;
      group.retired=true;
      for (const entry of group.entries) entry.invalidate(entry);
    }
    const unload=asset.once('unload',retired), remove=asset.once('remove',retired);
    group.detach=()=>{unload.off();remove.off();};
  }
  function rememberResource(entry,asset) {
    var group=resident.get(entry.identity);
    if (!group) {
      group={entries:new Set(),bytes:0,gpu:false,decoded:false,disposer:null};
      resident.set(entry.identity,group);
    }
    if (asset && !group.detach) watchAsset(group,asset);
    group.entries.add(entry);
    // Keep the best size and disposal information for the entire lifetime
    // of the handle, including when its first alias leaves the cache.
    const priorGpu=group.gpu ? group.bytes : 0;
    const priorDecoded=group.decoded && !group.gpu ? group.bytes : 0;
    if (entry.category==='gpu') group.gpu=true;
    if (entry.category==='decoded' || entry.category==='audio') group.decoded=true;
    if (entry.handle) {
      const handles=group.handles ??= new Map();
      const lease=handles.get(entry.resource) || {refs:0,disposer:null};
      lease.refs++;
      if (entry.disposer) lease.disposer=entry.disposer;
      handles.set(entry.resource,lease);
    } else if (entry.disposer) group.disposer=entry.disposer;
    var bytes=Math.max(group.bytes,entry.bytes);
    trackedBytes+=bytes-group.bytes;
    if(group.gpu) trackedGpu+=bytes-priorGpu;
    trackedDecoded+=(group.decoded && !group.gpu ? bytes : 0)-priorDecoded;
    group.bytes=bytes;
    memoryChanged();
  }
  function forgetResource(entry,automatic) {
    var group=resident.get(entry.identity);
    if (!group || !group.entries.delete(entry)) return;
    const lease=group.handles?.get(entry.resource);
    const releaseHandle=lease && --lease.refs===0 && group.handles.size>1;
    if (releaseHandle) group.handles.delete(entry.resource);
    if (!group.entries.size) {
      resident.delete(entry.identity);
      group.detach?.();
      trackedBytes-=group.bytes;
      if(group.gpu) trackedGpu-=group.bytes;
      else if(group.decoded) trackedDecoded-=group.bytes;
      if (group.retired) {memoryChanged();return;}
      if (automatic && group.gpu) {
        gpuEvictions++;
        gpuEvictedBytes+=group.bytes;
      }
      // If the texture itself was also retained, let the final registry
      // handle close it after all aliases are gone.
      if (group.handles?.size) {
        for (const [handle,owner] of group.handles) disposeSingleResource(handle,owner.disposer);
      } else disposeSingleResource(entry.resource,entry.disposer || group.disposer);
    } else if (group.retired) return;
    else if (group.gpu && !automatic) {
      // Removing a pinned alias may unblock a previously skipped group.
      requestSweep(100);
    }
    // A custom disposer can re-enter the tracker. Finish bookkeeping first.
    if (releaseHandle) disposeSingleResource(entry.resource,lease.disposer);
    memoryChanged();
  }
  function setPressure(next) {
    if (next===memoryPressure) return;
    memoryPressure=next;
    refreshProfile();
    try {window.StudyVerseAssets?.setMemoryPressure?.(next);} catch (_e) {}
    memoryObservers.forEach(function(notify){try {notify(next);} catch (_e) {}});
    notifyMemory();
  }
  function sweepMemory(hidden) {
    if (memoryStopped || !memoryBudget) return;
    var now=memoryNow(), nextExpiry=Infinity, candidates=[];
    if (workingBytes()>=memoryBudget*0.9) setPressure(true);
    var target=Math.floor(memoryBudget*0.75);
    // Skip the entire group when a second tracker still holds the same object.
    resident.forEach(function(group) {
      var newest=-Infinity, gpu=group.gpu;
      for (var e of group.entries) {
        if (!e.autoTrim || !e.canEvict(e)) return;
        newest=Math.max(newest,e.idleSince);
      }
      var expired=gpu && (hidden || now-newest>=idleGpuMs);
      if (gpu && !expired) nextExpiry=Math.min(nextExpiry,newest+idleGpuMs);
      if (expired || memoryPressure) candidates.push({group:group,expired:expired,age:newest,gpu:gpu});
    });
    candidates.sort(function(a,b){
      return Number(b.expired)-Number(a.expired) || Number(b.gpu)-Number(a.gpu) || a.age-b.age;
    });
    // Bound disposal work per turn. Recheck after every creator callback,
    // since it can synchronously acquire or pin another candidate.
    var removed=0;
    for (var candidate of candidates) {
      if (!candidate.expired && workingBytes()<=target) break;
      if (removed>=12) {requestSweep(32);break;}
      var entries=Array.from(candidate.group.entries);
      if (entries.some(function(e){return !e.autoTrim || !e.canEvict(e) || e.idleSince>candidate.age;})) continue;
      for (var entry of entries) if (entry.evict(entry,true)) removed++;
    }
    if (workingBytes()<=target) setPressure(false);
    if (Number.isFinite(nextExpiry)) requestSweep(Math.max(1,Math.ceil(nextExpiry-memoryNow())));
  }
  function onMemoryVisibility() {
    if (document.hidden) sweepMemory(true);
  }
  if (typeof document!=='undefined' && document.addEventListener)
    document.addEventListener('visibilitychange',onMemoryVisibility);
  if (registerGlobalCleanup) registerGlobalCleanup(function(){
    memoryStopped=true;
    if (sweepTimer!==null) clearTimeout(sweepTimer);
    if (reportTimer!==null) clearTimeout(reportTimer);
    if (typeof document!=='undefined' && document.removeEventListener)
      document.removeEventListener('visibilitychange',onMemoryVisibility);
    memoryObservers.clear();
    resident.clear();
  });
`;
