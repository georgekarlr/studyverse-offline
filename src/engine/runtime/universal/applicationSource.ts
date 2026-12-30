// Each profile selects native PlayCanvas constructors at application startup.
// Keep the bundled namespace intact for projects that need additional systems.
export const APPLICATION_SOURCE = String.raw`
  // Raw AppBase instances get a graphics device during init. Attach exactly
  // once at start or when the first host helper needs the initialized app.
  const pendingApps=new Map();
  function forgetPendingApp(){pendingApps.delete(this);}
  function applicationStarted() {
    bindingFor(this);
  }
  function prepareApplication(app,pc) {
    if (appBindings.has(app) || pendingApps.has(app)) return app;
    if (typeof __registerPlayCanvasApp==='function') __registerPlayCanvasApp(app,pc,getPerformanceProfile);
    pendingApps.set(app,pc);
    app.once('destroy',forgetPendingApp);
    app.once('start',applicationStarted);
    return app;
  }
  function bindingFor(app) {
    const binding=appBindings.get(app);
    if (binding || !app?.graphicsDevice || !pendingApps.has(app)) return binding;
    registerApplication(app,pendingApps.get(app));
    return appBindings.get(app);
  }
  function registerApplication(app,pc) {
    if (appBindings.has(app)) return app;
    if (pendingApps.delete(app)) {
      app.off('destroy',forgetPendingApp);
      app.off('start',applicationStarted);
    } else if (typeof __registerPlayCanvasApp==='function') {
      __registerPlayCanvasApp(app,pc,getPerformanceProfile);
    }
    trackDevice(app.graphicsDevice);
    try {attachPlayCanvas(app,pc);} catch (_e) { /* Optional APIs must not prevent launch. */ }
    return app;
  }
`;

export const PROFILE_SOURCE = String.raw`
  // Capacity is an author decision. Size PlayCanvas buffers once, before the
  // first draw. Never count lights in the frame loop or shrink them by preset.
  function lightingBudget(device,lighting) {
    if (lighting===undefined) return;
    if (!lighting || typeof lighting!=='object' || Array.isArray(lighting))
      throw Error('Provide clustered lighting limits.');
    const {maxLights,maxLightsPerCell}=lighting;
    const limit=Math.min(65535,device.maxTextureSize-1);
    if (maxLights!==undefined && (!Number.isInteger(maxLights) || maxLights<1 || maxLights>limit))
      throw Error('Choose a positive integer maxLights within the device limit.');
    const cellLimit=Math.min(255,maxLights ?? 255);
    if (maxLightsPerCell!==undefined &&
        (!Number.isInteger(maxLightsPerCell) || maxLightsPerCell<1 || maxLightsPerCell>cellLimit))
      throw Error('Choose maxLightsPerCell from 1 to the smaller of maxLights or 255.');
    if (maxLights===undefined && maxLightsPerCell===undefined)
      throw Error('Specify maxLights or maxLightsPerCell.');
    return {maxLights,maxLightsPerCell:maxLightsPerCell ?? cellLimit};
  }
  function profileOptions(pc,options) {
    const {profile='standard-3d',graphicsDevice,audio=false,animation=false,sprites=false,particles=false,
      batching=false,unlit=false,lighting,componentSystems=[],resourceHandlers=[],...extra}=options;
    const spriteProfile=profile==='lightweight-2d';
    if (!spriteProfile && profile!=='standard-3d') throw Error('Unknown PlayCanvas application profile.');
    const systems=[pc.CameraComponentSystem], handlers=[pc.TextureHandler,pc.JsonHandler,pc.BinaryHandler];
    if (!spriteProfile) {
      systems.push(pc.RenderComponentSystem);
      if (unlit!==true) systems.push(pc.LightComponentSystem);
      handlers.push(pc.RenderHandler,pc.MaterialHandler,pc.CubemapHandler,pc.ContainerHandler);
    }
    if (animation) {
      systems.push(pc.AnimComponentSystem);
      handlers.push(pc.AnimationHandler,pc.AnimClipHandler,pc.AnimStateGraphHandler);
    }
    if (spriteProfile || sprites) {
      systems.push(pc.SpriteComponentSystem);
      handlers.push(pc.TextureAtlasHandler,pc.SpriteHandler);
    }
    if (particles) systems.push(pc.ParticleSystemComponentSystem);
    if (audio) {
      systems.push(pc.SoundComponentSystem,pc.AudioListenerComponentSystem);
      handlers.push(pc.AudioHandler);
    }
    // Extensions are additive. Validate before allocating an app or audio context.
    function constructors(defaults,extensions){
      if (!Array.isArray(extensions)) throw Error('Provide an array of PlayCanvas constructors.');
      const types=new Set([...defaults,...extensions]);
      for (const type of types) if (typeof type!=='function') throw Error('Missing PlayCanvas constructor.');
      return Array.from(types);
    }
    const settings=Object.assign(new pc.AppOptions(),{
      devtools:false,batchManager:batching ? pc.BatchManager : undefined
    },extra,{
      graphicsDevice,
      componentSystems:constructors(systems,componentSystems),
      resourceHandlers:constructors(handlers,resourceHandlers)
    });
    if (!settings.soundManager && (audio || settings.componentSystems.includes(pc.SoundComponentSystem) ||
        settings.componentSystems.includes(pc.AudioListenerComponentSystem) || settings.resourceHandlers.includes(pc.AudioHandler)))
      settings.soundManager=new pc.SoundManager();
    return settings;
  }
  function createPlayCanvasApp(pc,canvas,options={}) {
    // Named imports keep the compact build eligible. A factory device
    // identifies its bound module until ownership passes to the app.
    if (arguments.length===2 && canvas?.graphicsDevice) {
      options=canvas;
      canvas=pc;
      pc=devices.get(options.graphicsDevice);
    }
    const device=options.graphicsDevice;
    const library=nativeLibraries.get(pc) ?? pc;
    const AppBase=library?.AppBase;
    if (!AppBase || !pc.AppOptions || !canvas || device?.canvas!==canvas ||
        !['webgl2','webgpu'].includes(device.deviceType))
      throw Error('Create a PlayCanvas graphics device for this canvas first.');
    // Native projects can supply exactly their own systems and handlers.
    const native=options instanceof pc.AppOptions;
    const budget=native ? undefined : lightingBudget(device,options.lighting);
    const settings=native ? options : profileOptions(pc,options);
    // We own init here, so skip the proxy and pending-start listeners.
    const app=new AppBase(canvas);
    try {
      app.init(settings);
      // Disabling clusters is one-way. Preserve native options and explicitly
      // installed lights. WebGPU requires clusters even for baked scenes.
      if (!native && !app.systems.light && (options.unlit===true ||
          (options.profile==='lightweight-2d' && !options.componentSystems?.length))) {
        if (device.deviceType==='webgl2') app.scene.clusteredLightingEnabled=false;
        else app.scene.lighting.shadowsEnabled=false;
      }
      if (budget && app.systems.light && app.scene.clusteredLightingEnabled) {
        const lighting=app.scene.lighting;
        if (budget.maxLights!==undefined) lighting.maxLights=budget.maxLights;
        lighting.maxLightsPerCell=budget.maxLightsPerCell;
      }
      return registerApplication(app,library);
    } catch (error) {
      try {app.destroy();} catch (_e) {}
      throw error;
    }
  }
`;
