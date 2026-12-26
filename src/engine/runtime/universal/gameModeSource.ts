// Guest-side decisions are local to a single game. The name can carry only
// presentation hints. It is never a token, a capability or a source of trust.
export const GAME_MODE_SOURCE = String.raw`
  var launchHints = typeof window === 'object' && typeof window.name === 'string'
    ? /^sv-game:(default|low-power|high-performance):(warm|cold)$/.exec(window.name) : null;
  var gameModeEnabled = !!launchHints;
  var gamePower = launchHints && launchHints[1]!=='default' ? launchHints[1] : null;
  var gameRelief = false, reliefListeners = new Set();
  function graphicsOptions(options) {
    if (!automaticGraphics || !gameModeEnabled || !gamePower || options?.powerPreference != null) return options;
    return Object.assign({},options,{powerPreference:gamePower});
  }
  function effectiveEffect(key) {
    return graphicsOverrides[key] || (gameRelief ? (key==='shadows' ? 'low' : 'off') : null);
  }
  function setGameRelief(next) {
    if (gameRelief===next) return;
    gameRelief=next;
    reliefListeners.forEach(function(notify){notify();});
    Object.keys(effectHandlers).forEach(function(key){
      if (!graphicsOverrides[key]) effectHandlers[key].forEach(function(handler){effectChange(key,handler);});
    });
    try {window.StudyVerseAssets?.setTextureQuality?.(textureQuality());} catch (_e) {}
  }

  // Engine creation is asynchronous for WebGPU. Only games providing both
  // factories can switch safely. A failed attempt must use a separate canvas.
  async function createGameRenderer(factories) {
    if (typeof factories?.webgl2!=='function') throw Error('Provide a WebGL 2 renderer factory.');
    var options=graphicsOptions({});
    if (typeof factories.webgpu==='function' && typeof navigator!=='undefined' && navigator.gpu?.requestAdapter) {
      try {
        var adapter=await navigator.gpu.requestAdapter(options);
        if (adapter) {
          var renderer=await factories.webgpu(adapter,options);
          if (renderer) return renderer;
        }
      } catch (_e) { /* The browser can reject a device even after finding an adapter. */ }
    }
    return await factories.webgl2(options);
  }

  // PlayCanvas 2.10 builds material variants on a real draw. Request one
  // frame through its own tick so WebGPU frame setup and XR remain engine-owned.
  var warmingFrames = new Map();
  if (registerGlobalCleanup) registerGlobalCleanup(function(){
    warmingFrames.forEach(function(job){ job.cancel(); });
  });
  function warmPlayCanvasFrame(app) {
    if (app.xr?.active || app.graphicsDevice.contextLost || document.hidden ||
        typeof app.once!=='function' || typeof app.off!=='function' || !('renderNextFrame' in app)) return false;
    var existing=warmingFrames.get(app);
    if (existing) return existing.promise;
    var resolveFrame, timer, settled=false;
    var promise=new Promise(function(resolve){resolveFrame=resolve;});
    function finish(ok) {
      if (settled) return;
      settled=true;
      clearTimeout(timer);
      warmingFrames.delete(app);
      try {app.off('postrender',drawn);app.off('destroy',cancel);} catch (_e) {}
      resolveFrame(ok);
    }
    function cancel(){finish(false);}
    function drawn(){finish(!memoryStopped && !memoryPressure && !app.graphicsDevice?.contextLost);}
    warmingFrames.set(app,{promise:promise,cancel:cancel});
    try {
      timer=setTimeout(cancel,1000);
      app.once('destroy',cancel);
      app.once('postrender',drawn);
      app.renderNextFrame=true;
    } catch (_e) {cancel();}
    return promise;
  }

  // Call during scene loading with representative materials, including special
  // attacks. Never trigger shader compilation from the live frame callback.
  async function prewarmShaders(renderer,scene,camera) {
    if (!gameModeEnabled || launchHints?.[2]!=='warm' || !scene || memoryPressure || memoryStopped) return false;
    try {
      if (renderer?.scene===scene && renderer.graphicsDevice && typeof renderer.render==='function') {
        return await warmPlayCanvasFrame(renderer);
      }
      if (camera && typeof renderer?.compileAsync==='function') {
        await renderer.compileAsync(scene,camera);
        return true;
      }
      if (Array.isArray(scene.meshes)) {
        var seen=new Set();
        for (var mesh of scene.meshes) {
          if (seen.size>=64 || memoryPressure || memoryStopped) break;
          var mat=mesh?.material;
          if (!mat || seen.has(mat) || typeof mat.forceCompilationAsync!=='function') continue;
          seen.add(mat);
          await mat.forceCompilationAsync(mesh);
        }
        return seen.size>0;
      }
    } catch (_e) { /* Optional; a normal first draw remains available. */ }
    return false;
  }
`;
