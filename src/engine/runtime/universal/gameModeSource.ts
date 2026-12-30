import {LAUNCH_HINTS} from './profileSource';
// Guest-side decisions are local to a single game. The name can carry only
// presentation hints. It is never a token, a capability or a source of trust.
export const GAME_MODE_SOURCE = String.raw`
  ${LAUNCH_HINTS}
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
  // PlayCanvas shares one native promise until precompile:end, even after
  // scanning the scene. A later stage must include its own new materials.
  let warmups;
  async function prewarmShaders(app,scene,options,signal) {
    if (launchHints?.[2]!=='warm' || !scene || app?.scene!==scene || !app.graphicsDevice ||
        typeof app.precompile!=='function' || app.frameRequestId==null || app.xr?.active ||
        app.graphicsDevice.contextLost || pageHidden || memoryPressure || memoryStopped) return false;
    try {
      const frustumCulling=options?.frustumCulling===true;
      warmups ??= new WeakMap();
      let job=warmups.get(app);
      // Requests made before the same scan share the native work. Only a
      // pending scan of an earlier scene or a different scope needs a wait.
      while (job && (job.scanned || job.frustumCulling!==frustumCulling)) {
        await job.promise;
        if (signal?.aborted || !app.graphicsDevice || app.graphicsDevice.contextLost ||
            app.scene!==scene || app.frameRequestId==null || app.xr?.active || pageHidden || memoryPressure || memoryStopped)
          return false;
        job=warmups.get(app);
      }
      const cameras=bindingFor(app)?.directCameras;
      if (cameras) for (const sync of cameras) sync();
      if (!job) {
        job={frustumCulling,scanned:false};
        const started=app.once?.('precompile:start',()=>{job.scanned=true;});
        try {
          job.promise=app.precompile({frustumCulling});
          warmups.set(app,job);
          await job.promise;
        } finally {
          started?.off();
          warmups.delete(app);
        }
      } else await job.promise;
      return !signal?.aborted && !!app.graphicsDevice && !app.graphicsDevice.contextLost && !memoryPressure && !memoryStopped;
    } catch (_e) {return false;}
  }
`;
