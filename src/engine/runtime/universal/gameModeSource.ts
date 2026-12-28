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

  // PlayCanvas owns shader and pipeline compilation, including concurrent
  // requests and teardown. An app driven only by manual draws has no engine
  // tick to complete the promise, so leave it on the ordinary first-draw path.
  async function prewarmShaders(app,scene) {
    if (launchHints?.[2]!=='warm' || !scene || app?.scene!==scene || !app.graphicsDevice ||
        typeof app.precompile!=='function' || app.frameRequestId==null || app.xr?.active ||
        app.graphicsDevice.contextLost || document.hidden || memoryPressure || memoryStopped) return false;
    try {
      await app.precompile();
      return !!app.graphicsDevice && !app.graphicsDevice.contextLost && !memoryPressure && !memoryStopped;
    } catch (_e) {return false;}
  }
`;
