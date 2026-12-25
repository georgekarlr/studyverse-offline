// Guest-side decisions are local to a single game. The name can carry only
// presentation hints. It is never a token, a capability or a source of trust.
export const GAME_MODE_SOURCE = String.raw`
  var launchHints = typeof window === 'object' && typeof window.name === 'string'
    ? /^sv-game:(default|low-power|high-performance):(warm|cold)$/.exec(window.name) : null;
  var gameModeEnabled = !!launchHints;
  var gamePower = launchHints && launchHints[1]!=='default' ? launchHints[1] : null;
  var gameRelief = false;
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

  // Call during scene loading with representative materials, including special
  // attacks. Never trigger shader compilation from the live frame callback.
  async function prewarmShaders(renderer,scene,camera) {
    if (!gameModeEnabled || launchHints?.[2]!=='warm' || !scene || memoryPressure) return false;
    try {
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
