// Guest-side decisions are local to a single game. The name can carry only
// presentation hints. It is never a token, a capability or a source of trust.
export const GAME_MODE_SOURCE = String.raw`
  var launchHints = typeof window === 'object' && typeof window.name === 'string'
    ? /^sv-game:(default|low-power|high-performance):(warm|cold)(?::quiet)?$/.exec(window.name) : null;
  var gameModeEnabled = !!launchHints;
  var gamePower = launchHints && launchHints[1]!=='default' ? launchHints[1] : null;
  var gameRelief = false;
  function graphicsOptions(options) {
    if (!automaticGraphics) return options;
    // The back buffer is immutable after creation. Keep MSAA on CameraFrame
    // alone unless the project explicitly requests it for direct drawing.
    const power=gameModeEnabled && gamePower && options?.powerPreference==null;
    if (!power && options?.antialias!=null) return options;
    const device={...options};
    if (device.antialias==null) device.antialias=false;
    if (power) device.powerPreference=gamePower;
    return device;
  }
  function effectiveEffect(key) {
    if (key==='cascadeLimit') {
      if (!automaticGraphics || graphicsOverrides.shadows) return null;
      if (gameRelief || graphicsMode==='battery') return 1;
      return graphicsMode==='performance' ? 2 : null;
    }
    if (key==='postProcessing') {
      if (!automaticGraphics) return null;
      if (gameRelief || graphicsMode==='battery') return 'off';
      return graphicsMode==='performance' ? 'low' : null;
    }
    if (graphicsOverrides[key]) return graphicsOverrides[key];
    if (gameRelief) return key==='shadows' ? 'low' : 'off';
    return automaticGraphics && graphicsModes[graphicsMode].tier==='low' ? 'low' : null;
  }
`;

export const PREWARM_SOURCE = String.raw`
  // PlayCanvas owns shader and pipeline compilation, including concurrent
  // requests and teardown. An app driven only by manual draws has no engine
  // tick to complete the promise, so leave it on the ordinary first-draw path.
  async function prewarmShaders(app,scene,options) {
    if (launchHints?.[2]!=='warm' || !scene || app?.scene!==scene || !app.graphicsDevice ||
        typeof app.precompile!=='function' || app.frameRequestId==null || app.xr?.active ||
        app.graphicsDevice.contextLost || pageHidden || memoryPressure || memoryStopped) return false;
    try {
      const cameras=appBindings.get(app)?.directCameras;
      if (cameras) for (const sync of cameras) sync();
      await app.precompile({frustumCulling:options?.frustumCulling===true});
      return !!app.graphicsDevice && !app.graphicsDevice.contextLost && !memoryPressure && !memoryStopped;
    } catch (_e) {return false;}
  }
`;
