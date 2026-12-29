// Each profile selects native PlayCanvas constructors at application startup.
// Keep the bundled namespace intact for projects that need additional systems.
export const APPLICATION_SOURCE = String.raw`
  function registerApplication(app,pc) {
    trackDevice(app.graphicsDevice);
    if (typeof __registerPlayCanvasApp==='function') __registerPlayCanvasApp(app,pc,getPerformanceProfile);
    try {attachPlayCanvas(app,pc);} catch (_e) { /* Optional APIs must not prevent launch. */ }
    return app;
  }
  function createPlayCanvasApp(pc,canvas,options={}) {
    const {profile='standard-3d',graphicsDevice,audio=true,componentSystems=[],resourceHandlers=[],...extra}=options;
    if (!pc?.AppBase || !pc.AppOptions || !canvas || graphicsDevice?.canvas!==canvas ||
        !['webgl2','webgpu'].includes(graphicsDevice.deviceType))
      throw Error('Create a PlayCanvas graphics device for this canvas first.');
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
