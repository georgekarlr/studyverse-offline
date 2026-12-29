// Each profile selects native PlayCanvas constructors at application startup.
// Keep the bundled namespace intact for projects that need additional systems.
export const APPLICATION_SOURCE = String.raw`
  // Raw AppBase instances get a graphics device during init. Attach exactly
  // once at start or when the first host helper needs the initialized app.
  const pendingApps=new Map();
  function forgetPendingApp(){pendingApps.delete(this);}
  function applicationStarted() {
    const app=this;
    bindingFor(app);
    if (soleApp()===app) for (const adopt of waitingLoops) adopt(app);
  }
  function prepareApplication(app,pc) {
    if (typeof __registerPlayCanvasApp==='function') __registerPlayCanvasApp(app,pc,getPerformanceProfile);
    if (!app.graphicsDevice) {
      pendingApps.set(app,pc);
      app.once('destroy',forgetPendingApp);
    }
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
    if (pendingApps.delete(app)) app.off('destroy',forgetPendingApp);
    else prepareApplication(app,pc);
    trackDevice(app.graphicsDevice);
    try {attachPlayCanvas(app,pc);} catch (_e) { /* Optional APIs must not prevent launch. */ }
    return app;
  }
`;

export const PROFILE_SOURCE = String.raw`
  function profileOptions(pc,options) {
    const {profile='standard-3d',graphicsDevice,audio=true,componentSystems=[],resourceHandlers=[],...extra}=options;
    const advanced=profile==='advanced-3d', sprites=profile==='lightweight-2d';
    if (!advanced && !sprites && profile!=='standard-3d') throw Error('Unknown PlayCanvas application profile.');
    const systems=[pc.CameraComponentSystem], handlers=[pc.TextureHandler,pc.JsonHandler,pc.BinaryHandler];
    if (!sprites) {
      systems.push(pc.RenderComponentSystem,pc.LightComponentSystem,pc.AnimComponentSystem);
      handlers.push(pc.RenderHandler,pc.MaterialHandler,pc.CubemapHandler,pc.AnimationHandler,
        pc.AnimClipHandler,pc.AnimStateGraphHandler,pc.ContainerHandler);
    }
    if (sprites || advanced) {
      systems.push(pc.SpriteComponentSystem);
      handlers.push(pc.TextureAtlasHandler,pc.SpriteHandler);
    }
    if (advanced) systems.push(pc.ParticleSystemComponentSystem);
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
      devtools:false,batchManager:advanced ? pc.BatchManager : undefined
    },extra,{
      graphicsDevice,
      componentSystems:constructors(systems,componentSystems),
      resourceHandlers:constructors(handlers,resourceHandlers)
    });
    if (audio && !settings.soundManager) settings.soundManager=new pc.SoundManager();
    return settings;
  }
  function createPlayCanvasApp(pc,canvas,options={}) {
    const device=options.graphicsDevice;
    if (!pc?.AppBase || !pc.AppOptions || !canvas || device?.canvas!==canvas ||
        !['webgl2','webgpu'].includes(device.deviceType))
      throw Error('Create a PlayCanvas graphics device for this canvas first.');
    // Native projects can supply exactly their own systems and handlers.
    const settings=options instanceof pc.AppOptions ? options : profileOptions(pc,options);
    const app=new pc.AppBase(canvas);
    try {
      app.init(settings);
      return registerApplication(app,pc);
    } catch (error) {
      try {app.destroy();} catch (_e) {}
      throw error;
    }
  }
`;
