// The managed route attaches an initialized application explicitly. No
// interception of AppBase construction, start, init or the native update loop.
export const applicationSource = (lod:boolean) => String.raw`
  function registerPlayCanvasApp(app) {
    const AppBase=nativeLibrary?.AppBase;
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
      if (typeof __registerPlayCanvasApp==='function')
        __registerPlayCanvasApp(app,nativeLibrary,getPerformanceProfile${lod ? ',(entity,changed)=>observeHierarchy(bindingFor(app),entity,changed)' : ''});
      pendingDevices.delete(device);
      return app;
    } catch (error) {
      bindingFor(app)?.dispose(true);
      throw error;
    }
  }
`;
