import manifest from '../../../package.json' with { type: 'json' };

// The offline inventory, build and guest runtime must use the same immutable URL.
export const LOCAL_PLAYCANVAS_VERSION = manifest.devDependencies.playcanvas;
export const LOCAL_PLAYCANVAS_PATH = `/assets/studyverse-playcanvas-${LOCAL_PLAYCANVAS_VERSION}-appbase.js`;

// A second physical build of the same engine. The standard build remains the
// compatible fallback and the canonical offline package for arbitrary projects.
export const COMPACT_PLAYCANVAS_PATH = `/assets/studyverse-playcanvas-${LOCAL_PLAYCANVAS_VERSION}-appbase-core-v1.js`;

// Shared by dependency inspection and esbuild. Include the constructors and
// constants used internally by the SDK, offline assets and all native profiles.
export const COMPACT_PLAYCANVAS_EXPORTS = Object.freeze([
  'AppBase', 'AppOptions', 'BatchManager', 'Entity', 'Sprite', 'TextureAtlas', 'SpriteComponent', 'SPRITE_RENDERMODE_SIMPLE',
  'CameraComponentSystem', 'RenderComponentSystem', 'AnimComponentSystem', 'LightComponentSystem',
  'ParticleSystemComponentSystem', 'SpriteComponentSystem', 'SoundComponentSystem', 'AudioListenerComponentSystem',
  'RenderHandler', 'MaterialHandler', 'CubemapHandler', 'AnimationHandler', 'AnimClipHandler', 'AnimStateGraphHandler',
  'TextureHandler', 'JsonHandler', 'BinaryHandler', 'ContainerHandler', 'TextureAtlasHandler', 'SpriteHandler', 'AudioHandler',
  'ParticleSystemComponent', 'ParticleEmitter', 'CameraFrame', 'SmaaEffect', 'TaaEffect', 'PostEffect', 'PostEffectQueue',
  'ShaderMaterial', 'RenderPass', 'RenderPassForward', 'RenderPassShaderQuad', 'AnimComponent',
  'BLEND_ADDITIVE', 'BLEND_NORMAL', 'LAYERID_WORLD', 'Asset', 'AssetRegistry', 'Scene', 'GraphNode', 'Color',
  'Vec2', 'Vec3', 'Vec4', 'Mat3', 'Mat4', 'Quat', 'BoundingBox', 'BoundingSphere', 'Frustum', 'Ray', 'Mesh',
  'VertexBuffer', 'VertexFormat', 'BUFFER_DYNAMIC', 'BUFFER_STATIC', 'BUFFER_STREAM',
  'OFFSCREENUPDATE_FULL', 'OFFSCREENUPDATE_STATE', 'OFFSCREENUPDATE_NONE',
  'MeshInstance', 'StandardMaterial', 'Texture', 'TextureUtils', 'RenderTarget', 'Layer', 'Camera',
  'Keyboard', 'Mouse', 'TouchDevice', 'GamePads', 'Controller',
  'Sound', 'SoundComponent', 'SoundSlot', 'SoundManager', 'AudioListenerComponent', 'ContainerResource',
  'PIXELFORMAT_RGBA8', 'PIXELFORMAT_SRGBA8', 'PIXELFORMAT_DXT1', 'PIXELFORMAT_DXT3', 'PIXELFORMAT_DXT5', 'createGraphicsDevice', 'DEVICETYPE_WEBGPU',
  'DEVICETYPE_WEBGL2', 'FILLMODE_NONE', 'FILLMODE_FILL_WINDOW', 'FILLMODE_KEEP_ASPECT',
  'RESOLUTION_AUTO', 'RESOLUTION_FIXED', 'LIGHTTYPE_DIRECTIONAL', 'LIGHTTYPE_OMNI',
  'LIGHTTYPE_SPOT', 'SHADOWUPDATE_REALTIME', 'SHADOWUPDATE_THISFRAME', 'SHADOWUPDATE_NONE', 'PROJECTION_ORTHOGRAPHIC', 'PROJECTION_PERSPECTIVE',
  'LightComponent', 'LAYERID_UI', 'TONEMAP_LINEAR', 'GAMMA_SRGB', 'FILTER_LINEAR', 'FILTER_LINEAR_MIPMAP_LINEAR',
  'SoundInstance', 'EventHandler', 'version',
  'TYPE_FLOAT32', 'SEMANTIC_POSITION', 'SEMANTIC_NORMAL', 'SEMANTIC_TEXCOORD0', 'SEMANTIC_COLOR',
  'PRIMITIVE_TRIANGLES', 'INDEXFORMAT_UINT16', 'INDEXFORMAT_UINT32', 'CULLFACE_NONE',
]);
