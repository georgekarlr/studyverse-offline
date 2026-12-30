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
    if (launchHints?.[2]!=='warm' || !scene || typeof app?.precompile!=='function') return false;
    function available(){
      return !signal?.aborted && app.scene===scene && app.graphicsDevice && !app.graphicsDevice.contextLost &&
        app.frameRequestId!=null && !app.xr?.active && !pageHidden && !memoryPressure && !memoryStopped;
    }
    try {
      const frustumCulling=options?.frustumCulling===true;
      let retried=false;
      while (available()) {
        warmups ??= new WeakMap();
        let job=warmups.get(app);
        if (job && (job.scanned || job.frustumCulling!==frustumCulling)) {
          await job.promise;
          continue;
        }
        const cameras=bindingFor(app)?.directCameras;
        if (cameras) for (const sync of cameras) sync();
        if (!job) {
          job={frustumCulling,scanned:false};
          try {
            // PlayCanvas retains the first request's options until its scan.
            // A joined native promise also emits precompile:start, even if it
            // ignored our scope. Only a read of our options proves ownership.
            job.promise=app.precompile({
              get frustumCulling(){job.scanned=true;return frustumCulling;}
            });
            warmups.set(app,job);
            await job.promise;
          } finally {
            warmups.delete(app);
          }
        } else await job.promise;
        if (job.scanned) return !!available();
        // Give an overlapping direct call time to finish, then scan once
        // with our requested scope. Never loop on an unsupported device.
        if (retried) return false;
        retried=true;
      }
      return false;
    } catch (_e) {return false;}
  }
`;
