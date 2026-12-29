// Shared by resource trackers within one isolated game. No browser memory
// sampling or global cross-game cache. Only the last owner can destroy a handle.
export const MEMORY_PRESSURE_SOURCE = String.raw`
  var resident = new Map(), memoryObservers = new Set();
  var trackedBytes = 0, memoryBudget = 0, memoryPressure = false;
  // The engine counts submitted GPU resources. Trackers can describe the
  // same allocations, so take the larger GPU estimate, plus non-GPU bytes.
  var engineBytes=0, trackedGpu=0;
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
  function rememberResource(entry) {
    // Equal numeric handles in different contexts can represent different
    // resources. Only references and blob URLs identify shared ownership.
    var value=entry.resource;
    entry.identity=(value!==null && (typeof value==='object' || typeof value==='function') ||
      (typeof value==='string' && value.indexOf('blob:')===0)) ? value : entry;
    var group=resident.get(entry.identity);
    if (!group) {
      group={entries:new Set(),bytes:0,gpu:false,decoded:false,disposer:null};
      resident.set(entry.identity,group);
    }
    group.entries.add(entry);
    // Keep the best size and disposal information for the entire lifetime
    // of the handle, including when its first alias leaves the cache.
    const priorGpu=group.gpu ? group.bytes : 0;
    if (entry.category==='gpu') group.gpu=true;
    if (entry.category==='decoded' || entry.category==='audio') group.decoded=true;
    if (entry.disposer) group.disposer=entry.disposer;
    var bytes=Math.max(group.bytes,entry.bytes);
    trackedBytes+=bytes-group.bytes;
    if(group.gpu) trackedGpu+=bytes-priorGpu;
    group.bytes=bytes;
    memoryChanged();
  }
  function forgetResource(entry,automatic) {
    var group=resident.get(entry.identity);
    if (!group || !group.entries.delete(entry)) return;
    if (!group.entries.size) {
      resident.delete(entry.identity);
      trackedBytes-=group.bytes;
      if(group.gpu) trackedGpu-=group.bytes;
      if (automatic && group.gpu) {
        gpuEvictions++;
        gpuEvictedBytes+=group.bytes;
      }
      disposeSingleResource(entry.resource,entry.disposer || group.disposer);
    } else if (group.gpu && !automatic) {
      // Removing a pinned alias may unblock a previously skipped group.
      requestSweep(100);
    }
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
