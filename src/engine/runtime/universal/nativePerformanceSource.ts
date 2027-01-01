// Per-application native counters. No extra frame clock, graphics context,
// query buffers or timer polling. GPU timing belongs to PlayCanvas.
export const NATIVE_PERFORMANCE_SOURCE = String.raw`
  var showGpuTimings=false;
  function nativePerformance(binding) {
    const app=binding.app, device=app.graphicsDevice;
    const memory=attachMemory(app);
    let owned=null, until=0, retry=0;
    let gpu=null, lastGpu=-Infinity, version=-1, cpu=0, prep=null;
    // Never reuse a measurement from another resolution. Delayed profiler
    // results can arrive more than one tick after the frame was submitted.
    let minimumVersion=0;
    function invalidate(){
      gpu=null;
      lastGpu=-Infinity;
      minimumVersion=Number.isFinite(device.renderVersion) ? device.renderVersion+1 : 0;
    }
    function release(){
      if (owned) owned.enabled=false;
      owned=null;
    }
    function sync(now){
      const profiler=device.gpuProfiler;
      if (owned && owned!==profiler) release();
      if (hostPaused || binding.idle || pageHidden || device.contextLost || !profiler ||
          (!showGpuTimings && !(automaticGraphics && dynamicResolution() && now<until))) {
        release();
        return;
      }
      const capable=device.deviceType==='webgpu' ? device.supportsTimestampQuery : device.extDisjointTimerQuery;
      if (!capable) {release();return;}
      // A profiler already enabled by the project is never ours to disable.
      if (!profiler.enabled) {profiler.enabled=true;owned=profiler;}
    }
    function reset(){
      prep=null;cpu=until=retry=memory.next=0;
      version=-1;
      invalidate();
      sync(performance.now());
    }
    function probe(now){
      if (!showGpuTimings && now>=retry) {
        until=now+650;retry=now+6000;
        sync(now);
      }
    }
    function stopProbe(){
      until=retry=0;
      if (!showGpuTimings) release();
    }
    // PlayCanvas runs framerender after timing update and before timing render.
    // Read the native timestamps even when the overlay is closed. A game can
    // request its first draw inside framerender, after the SDK's pre-hook.
    function scenePreparation(){
      const stats=app.stats, frame=stats?.frame;
      if (!Number.isFinite(frame?.updateStart) || !Number.isFinite(frame.renderStart)) return null;
      return Math.max(0,frame.renderStart-frame.updateStart-(stats.cpuUpdateTime || 0));
    }
    function prepared(){
      if (binding.ticked && !pageHidden && !app.xr?.active)
        prep=scenePreparation() ?? (binding.renderTime==null ? null : Math.max(0,performance.now()-binding.renderTime));
    }
    function expire(now){
      // A skipped draw only needs a timestamp during an active GPU probe.
      if (owned && !showGpuTimings && (!automaticGraphics || (now ?? performance.now())>=until)) release();
    }
    function checkMemory(now){
      if (now>=memory.next) {
        memory.next=now+1000;
        sampleEngineMemory(memory,app.stats?.vramTotalBytes);
      }
    }
    // Only dynamic resolution consumes smoothed timings. Reports and
    // getStats read the native counters directly at the time of the request.
    function sampleLoad(now){
      const ms=gpuFrameTime(app);
      const current=device.gpuProfiler?.renderVersion;
      if (ms!==null && (!Number.isFinite(current) || (current!==version && current>=minimumVersion))) {
        version=current;
        gpu=now-lastGpu>400 ? ms : gpu*.8+ms*.2;
        lastGpu=now;
      }
      const spent=(app.stats?.cpuUpdateTime||0)+(scenePreparation() ?? prep ?? 0)+(app.stats?.cpuRenderTime||0);
      cpu=cpu ? cpu*.8+spent*.2 : spent;
    }
    function lost(){
      binding.interruptPresentation();
      yieldResolution(binding);
      release();
      memory.next=0;
      sampleEngineMemory(memory,0);
      gpu=prep=null;cpu=until=0;lastGpu=-Infinity;
    }
    function dispose(){
      device.off?.('devicelost',lost);
      release();
      detachMemory(memory,app);
    }
    device.on?.('devicelost',lost);
    binding.cleanup(dispose);
    reset();
    return {sync,reset,probe,stopProbe,expire,checkMemory,sampleLoad,invalidate,prepared,
      clearPreparation(){prep=null;},
      get prep(){return prep;},
      get cpu(){return cpu;},
      gpu(now){return now-lastGpu<400 ? gpu : null;}
    };
  }
`;
