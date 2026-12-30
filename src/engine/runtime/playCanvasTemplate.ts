// Authoring only. The generated game imports native constructors by name,
// so the offline linker can omit all unselected systems and handlers.
export const sceneTypes = {sprites:'2D sprites', procedural:'Procedural 3D', unlit:'Unlit 3D', lit:'Lit 3D'} as const;
export type SceneType = keyof typeof sceneTypes;

export function sceneFeatures(type:SceneType) {
  const systems=['CameraComponentSystem'];
  const handlers=type==='procedural' ? [] : ['TextureHandler'];
  if (type==='sprites') {
    systems.push('SpriteComponentSystem');
    handlers.push('TextureAtlasHandler','SpriteHandler');
  } else {
    systems.push('RenderComponentSystem');
    if (type==='lit') systems.push('LightComponentSystem');
    if (type!=='procedural') handlers.push('RenderHandler');
  }
  return {systems,handlers};
}

export function playCanvasTemplate(type:SceneType) {
  const {systems,handlers}=sceneFeatures(type);
  const lighting=type==='lit' ? '' : `
    if (device.deviceType === DEVICETYPE_WEBGL2) app.scene.clusteredLightingEnabled = false;
    else app.scene.lighting.shadowsEnabled = false;`;
  return `import {
  AppBase, AppOptions, createGraphicsDevice, DEVICETYPE_WEBGPU, DEVICETYPE_WEBGL2, RESOLUTION_AUTO,
  ${[...systems,...handlers].join(', ')}
} from 'playcanvas';
import { registerPlayCanvasApp, observeViewport } from 'studyverse/sdk';

// Size the canvas in CSS. Add a camera and scene, call app.start() once and destroy on exit.
export async function createScene(canvas, signal, onResize = () => {}) {
  signal?.throwIfAborted();
  const device = await createGraphicsDevice(canvas, {
    deviceTypes: [DEVICETYPE_WEBGPU, DEVICETYPE_WEBGL2]
  });
  let app;
  try {
    signal?.throwIfAborted();
    app = new AppBase(canvas);
    const options = new AppOptions();
    options.graphicsDevice = device;
    options.devtools = false;
    options.componentSystems = [${systems.join(', ')}];${handlers.length ? `\n    options.resourceHandlers = [${handlers.join(', ')}];` : ''}
    app.init(options);${lighting}
    registerPlayCanvasApp(app);
    const { width, height } = canvas.style || {};
    if (width && height && width !== 'auto' && height !== 'auto') {
      observeViewport(app, onResize);
    } else {
      app.setCanvasResolution(RESOLUTION_AUTO);
    }
    return app;
  } catch (error) {
    if (app?.graphicsDevice) app.destroy();
    else device.destroy();
    throw error;
  }
}`;
}
