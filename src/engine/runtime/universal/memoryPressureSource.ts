import { IDLE_LIST_SOURCE } from './idleListSource';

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
  // AppStats reports device-wide allocations. Multiple bindings can see
  // the same buffers, even when they render on independent clocks.
  const deviceMemory=new Map();
  function attachMemory(app){
    const device=app.graphicsDevice;
    let memory=deviceMemory.get(device);
    if (!memory) {
      memory={device,apps:new Set(),bytes:0,next:0};
      deviceMemory.set(device,memory);
    }
    memory.apps.add(app);
    return memory;
  }
  function detachMemory(memory,app){
    memory.apps.delete(app);
    if (memory.apps.size) return;
    deviceMemory.delete(memory.device);
    sampleEngineMemory(memory,0);
  }
  function recordEngineMemory(memory,bytes){
    if (memoryStopped || !Number.isSafeInteger(bytes) || bytes<0 || memory.bytes===bytes) return false;
    if (!memoryBudget && bytes) memoryBudget=detectCapabilities(memory.device).workingSetBudgetBytes;
    engineBytes+=bytes-memory.bytes;
    memory.bytes=bytes;
    return true;
  }
  function readDeviceMemory(memory){
    if (memory.apps.size && !memory.device.contextLost)
      recordEngineMemory(memory,memory.apps.values().next().value.stats?.vramTotalBytes);
  }
  function refreshEngineMemory(){
    for (const memory of deviceMemory.values()) readDeviceMemory(memory);
    checkPressure();
  }
  function sampleEngineMemory(memory,bytes){
    if (recordEngineMemory(memory,bytes)) checkPressure();
  }
  function checkPressure(){
    if (!memoryBudget || memoryStopped) return;
    const total=workingBytes();
    if (total>=memoryBudget*.9) {
      setPressure(true);
      if (!sweeping && (idleGpu.first || idleOther.first)) requestSweep(100);
    } else if (total<=memoryBudget*.75) setPressure(false);
  }
  var gpuEvictions = 0, gpuEvictedBytes = 0;
  var sweepTimer = null, sweepDue = Infinity, reportTimer = null, memoryStopped = false;
  var idleGpuMs = 30000, sweeping = false;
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
    if (!hostTelemetry || memoryStopped || reportTimer!==null || typeof setTimeout!=='function') return;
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
    if (!sweeping && (memoryPressure || workingBytes()>=memoryBudget*0.9)) requestSweep(100);
    notifyMemory();
  }
  // Intrusive LRU lists keep touches and removals allocation-free. A key
  // belongs to its tracker. A shared allocation is separately eligible for
  // global cleanup only after every owner has released and unpinned it.
  ${IDLE_LIST_SOURCE}
  const idleGpu=idleList(),idleOther=idleList();
  function scheduleIdle(group){
    if (group.blocked || group.retired) return;
    if (group.gpu) {
      group.idleSince=memoryNow();
      idleGpu.touch(group);
      if (memoryPressure || workingBytes()>=memoryBudget*.9 ||
          (typeof document!=='undefined' && document.hidden)) requestSweep(100);
      else requestSweep(idleGpuMs);
    } else {
      idleOther.touch(group);
      if (memoryPressure || workingBytes()>=memoryBudget*.9) requestSweep(100);
    }
  }
  function protectResource(entry){
    if (!entry.queue) return;
    entry.queue.remove(entry);
    if (entry.autoTrim) {
      const group=entry.group;
      group.blocked++;
      group.queue?.remove(group);
    }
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
      group.queue?.remove(group);
      for (const entry of group.entries) entry.invalidate(entry);
    }
    const unload=asset.once('unload',retired), remove=asset.once('remove',retired);
    group.detach=()=>{unload.off();remove.off();};
  }
  function rememberResource(entry,asset) {
    var group=resident.get(entry.identity);
    if (!group) {
      group={entries:new Set(),bytes:0,gpu:false,decoded:false,disposer:null,blocked:0};
      resident.set(entry.identity,group);
    }
    if (asset && !group.detach) watchAsset(group,asset);
    group.entries.add(entry);
    entry.group=group;
    group.blocked++;
    group.queue?.remove(group);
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
    const group=entry.group;
    if (!group.entries.delete(entry)) return;
    const blocked=!entry.queue || !entry.autoTrim;
    entry.queue?.remove(entry);
    if (blocked) group.blocked--;
    if (!group.entries.size) group.queue?.remove(group);
    else if (blocked) scheduleIdle(group);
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
    if (memoryStopped || !memoryBudget || sweeping) return;
    sweeping=true;
    try {evictIdle(hidden);} finally {sweeping=false;}
  }
  function evictIdle(hidden) {
    const now=memoryNow(), target=Math.floor(memoryBudget*.75);
    // An upload or unload may have happened since the last rendered frame.
    // Refresh once before trusting a pressure signal, including while paused.
    if (memoryPressure || workingBytes()>=memoryBudget*.9) refreshEngineMemory();
    // GPU groups age in release order. Pressure also admits the oldest
    // other allocation after the GPU queue is exhausted. Re-read the head
    // after every disposal because user callbacks can acquire or pin keys.
    for (let removed=0;;removed++) {
      const group=idleGpu.first || idleOther.first;
      if (!group) break;
      const expired=group.gpu && (hidden || now-group.idleSince>=idleGpuMs);
      if (!expired && (!memoryPressure || workingBytes()<=target)) break;
      if (removed>=12) {requestSweep(32);break;}
      const entry=group.entries.values().next().value;
      // Capture the owner before destroy() drops the device reference.
      // Releasing an alias alone does not free the underlying allocation.
      const recheck=memoryPressure && group.gpu && group.entries.size===1 && engineBytes;
      const owner=recheck && deviceMemory.get(entry.identity.device);
      if (!entry.evict(entry,true)) break;
      if (owner) readDeviceMemory(owner);
      // Custom disposers can wrap resources on more than one device.
      else if (recheck) refreshEngineMemory();
    }
    if (workingBytes()<=target) setPressure(false);
    if (idleGpu.first && !hidden && idleGpu.first.idleSince+idleGpuMs>now)
      requestSweep(Math.max(1,Math.ceil(idleGpu.first.idleSince+idleGpuMs-memoryNow())));
  }
  function onMemoryVisibility() {
    if (document.hidden) sweepMemory(true);
    else if (!gameplayPaused) for (const resume of backgroundObservers) resume();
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
    backgroundObservers.clear();
    deviceMemory.clear();
    for (const group of resident.values()) group.queue?.remove(group);
    resident.clear();
  });
`;
