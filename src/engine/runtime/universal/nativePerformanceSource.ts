// Per-application native counters. No extra frame clock, graphics context,
// query buffers or timer polling. GPU timing belongs to PlayCanvas.
export const NATIVE_PERFORMANCE_SOURCE = String.raw`
  var showGpuTimings=false;
  function nativePerformance(binding) {
    const app=binding.app, device=app.graphicsDevice;
    let owned=null, until=0, retry=0, nextMemory=0;
    let gpu=null, lastGpu=-Infinity, cpu=0, prep=null;
    function release(){
      if (owned) owned.enabled=false;
      owned=null;
    }
    function sync(now){
      const profiler=device.gpuProfiler;
      if (owned && owned!==profiler) release();
      if (document.hidden || device.contextLost || !profiler ||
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
      gpu=prep=null;cpu=until=retry=nextMemory=0;
      lastGpu=-Infinity;
      sync(performance.now());
    }
    function probe(now){
      if (!showGpuTimings && now>=retry) {
        until=now+650;retry=now+6000;
        sync(now);
      }
    }
    function prepared(){
      // framerender listeners finish immediately before prerender. This
      // includes project listeners outside createLoop, excludes app.render.
      if (binding.ticked && !document.hidden && !app.xr?.active)
        prep=Math.max(0,performance.now()-binding.time);
    }
    function expire(now){
      if (owned && !showGpuTimings && (now>=until || !automaticGraphics)) release();
    }
    function complete(now){
      if (now>=nextMemory) {
        nextMemory=now+1000;
        sampleEngineMemory(binding,app.stats?.vramTotalBytes);
      }
      const ms=gpuFrameTime(app);
      if (ms!==null) {
        gpu=now-lastGpu>1000 ? ms : gpu*.8+ms*.2;
        lastGpu=now;
      }
      const spent=(app.stats?.cpuUpdateTime||0)+(prep||0)+(app.stats?.cpuRenderTime||0);
      cpu=cpu ? cpu*.8+spent*.2 : spent;
    }
    function lost(){
      release();
      sampleEngineMemory(binding,0);
      gpu=prep=null;cpu=until=0;lastGpu=-Infinity;
    }
    function dispose(){
      app.off('prerender',prepared);
      device.off?.('devicelost',lost);
      lost();
    }
    app.on('prerender',prepared);
    device.on?.('devicelost',lost);
    binding.cleanup(dispose);
    reset();
    return {sync,reset,probe,expire,complete,
      get prep(){return prep;},
      get cpu(){return cpu;},
      gpu(now){return now-lastGpu<6000 ? gpu : null;}
    };
  }
`;
