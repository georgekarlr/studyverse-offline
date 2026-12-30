// The managed route attaches an initialized application explicitly. No
// interception of AppBase construction, start, init or the native update loop.
export const APPLICATION_SOURCE = String.raw`
  function bindingFor(app) {
    return activeBinding?.app===app ? activeBinding : null;
  }
  function registerPlayCanvasApp(app) {
    return attachApplication(app, nativeLibrary?.AppBase);
  }
  function attachApplication(app, AppBase) {
    if (graphicsClosed) throw Error('The session has ended.');
    if (bindingFor(app)) return app;
    if (activeBinding) throw Error('Destroy the active PlayCanvas application first.');
    if (!AppBase || !(app instanceof AppBase) || !app.graphicsDevice?.canvas ||
        !['webgl2','webgpu'].includes(app.graphicsDevice.deviceType) || typeof app.render!=='function')
      throw Error('Initialize a native PlayCanvas application before registering it.');
    const device=app.graphicsDevice;
    trackDevice(device);
    try {
      attachPlayCanvas(app,nativeLibrary);
      if (typeof __registerPlayCanvasApp==='function') __registerPlayCanvasApp(app,nativeLibrary,getPerformanceProfile);
      pendingDevices.delete(device);
      return app;
    } catch (error) {
      bindingFor(app)?.dispose(true);
      throw error;
    }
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
      if (unlit!==true) systems.push(typeof bindShadowLights==='function'
        ? bindShadowLights(pc.LightComponentSystem,pc) : pc.LightComponentSystem);
      handlers.push(pc.RenderHandler,pc.MaterialHandler,pc.CubemapHandler,pc.ContainerHandler);
    }
    if (animation) {
      systems.push(bindMotionSystem(pc.AnimComponentSystem,'onAnimationUpdate'));
      handlers.push(pc.AnimationHandler,pc.AnimClipHandler,pc.AnimStateGraphHandler);
    }
    if (spriteProfile || sprites) {
      systems.push(pc.SpriteComponentSystem);
      handlers.push(pc.TextureAtlasHandler,pc.SpriteHandler);
    }
    if (particles) systems.push(bindMotionSystem(pc.ParticleSystemComponentSystem,'onUpdate'));
    if (audio) {
      systems.push(pc.SoundComponentSystem,pc.AudioListenerComponentSystem);
      handlers.push(pc.AudioHandler);
    }
    // Extensions are additive. Validate before allocating an app or audio context.
    function constructors(defaults,extensions){
      if (!Array.isArray(extensions)) throw Error('Provide an array of PlayCanvas constructors.');
      const types=new Set(defaults);
      for (const type of extensions) {
        if (!defaults.some(Default=>type && typeof type==='function' && type.prototype && Default.prototype instanceof type)) types.add(type);
      }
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
  function createPlayCanvasApp(canvas,options={}) {
    if (graphicsClosed) throw Error('The session has ended.');
    if (activeBinding) throw Error('Destroy the active PlayCanvas application before creating another graphics device.');
    const pc=nativeLibrary, AppBase=pc?.AppBase, device=options.graphicsDevice;
    if (!AppBase || !pc.AppOptions || !canvas || device?.canvas!==canvas ||
        !['webgl2','webgpu'].includes(device.deviceType))
      throw Error('Create a PlayCanvas graphics device for this canvas first.');
    // Native projects can supply exactly their own systems and handlers.
    const native=options instanceof pc.AppOptions;
    const budget=native ? undefined : lightingBudget(device,options.lighting);
    const settings=native ? options : profileOptions(pc,options);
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
      return attachApplication(app, AppBase);
    } catch (error) {
      try {app.destroy();} catch (_e) {}
      throw error;
    }
  }
`;
