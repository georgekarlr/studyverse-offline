import { LOCAL_BABYLON_PATH, LOCAL_BABYLON_VERSION } from '../localBabylonBundle';
import { LOCAL_THREE_PATH, LOCAL_THREE_VERSION } from '../localThreeBundle';
import {
  LOCAL_BABYLON_GUI_PATH,
  LOCAL_BABYLON_LOADERS_PATH,
  LOCAL_BABYLON_MATERIALS_PATH,
  LOCAL_DECODER_PATH,
  LOCAL_DECODER_VERSION,
  LOCAL_HOWLER_PATH,
  LOCAL_HOWLER_VERSION,
  LOCAL_MATTER_PATH,
  LOCAL_MATTER_VERSION,
  LOCAL_PIXI_PATH,
  LOCAL_PIXI_VERSION,
  LOCAL_PLAYCANVAS_PATH,
  LOCAL_PLAYCANVAS_VERSION,
  LOCAL_RAPIER2D_PATH,
  LOCAL_RAPIER2D_VERSION,
  LOCAL_RAPIER3D_PATH,
  LOCAL_RAPIER3D_VERSION,
  LOCAL_THREE_ADDONS_PATH,
  LOCAL_THREE_WEBGPU_PATH,
  type PackageBundleId,
} from '../localPackageBundles';
import {
  UNIVERSAL_SDK_BUILTIN_ID,
  UNIVERSAL_SDK_EXPORTS,
  UNIVERSAL_SDK_PACKAGE_NAME,
  UNIVERSAL_SDK_VERSION,
} from './universalSdkContract';

export type PackageTransportKind = 'inline_sdk' | 'bundled_asset';

export interface RegisteredPackageEntry {
  readonly name: string;
  readonly version: string;
  readonly builtinId: string;
  readonly bundleId: PackageBundleId | null;
  readonly license: string;
  readonly transport: PackageTransportKind;
  readonly assetPath: string | null;
  readonly subpathAssetPaths?: Readonly<Record<string, string>>;
  readonly integrityScheme: 'versioned-surface-lock';
  readonly exportMap: Readonly<Record<string, readonly string[]>>;
  readonly browserConditions: readonly string[];
  readonly peerDependencies: readonly string[];
  readonly transitiveDependencies: readonly string[];
  readonly runtimeNeeds: readonly string[];
  readonly workerSupport: 'none' | 'main_thread_only' | 'optional_blob';
  readonly webgpuSupport: 'none' | 'conditional';
  readonly compressedTextureSupport: readonly string[];
  readonly limitations: readonly string[];
  readonly compatibleWithHtmlEntry: boolean;
  readonly mutuallyExclusiveGroup?: string;
  readonly ready: boolean;
  readonly summary: string;
}

export const THREE_EXPORT_SURFACE = [
  'REVISION',
  'WebGLRenderer',
  'Scene',
  'PerspectiveCamera',
  'OrthographicCamera',
  'Group',
  'Object3D',
  'Mesh',
  'InstancedMesh',
  'Points',
  'Line',
  'LineSegments',
  'PlaneGeometry',
  'BoxGeometry',
  'SphereGeometry',
  'CylinderGeometry',
  'BufferGeometry',
  'BufferAttribute',
  'Float32BufferAttribute',
  'MeshBasicMaterial',
  'MeshStandardMaterial',
  'MeshPhongMaterial',
  'MeshLambertMaterial',
  'PointsMaterial',
  'LineBasicMaterial',
  'ShaderMaterial',
  'TextureLoader',
  'LoadingManager',
  'FileLoader',
  'CompressedTexture',
  'CanvasTexture',
  'DataTexture',
  'Texture',
  'AmbientLight',
  'DirectionalLight',
  'PointLight',
  'SpotLight',
  'HemisphereLight',
  'Raycaster',
  'Vector2',
  'Vector3',
  'Vector4',
  'Matrix4',
  'Quaternion',
  'Euler',
  'Color',
  'MathUtils',
  'Clock',
  'AnimationMixer',
  'AnimationClip',
  'AnimationAction',
  'AnimationUtils',
  'Bone',
  'Skeleton',
  'SkinnedMesh',
  'SkeletonHelper',
  'KeyframeTrack',
  'VectorKeyframeTrack',
  'QuaternionKeyframeTrack',
  'NumberKeyframeTrack',
  'Uint16BufferAttribute',
  'LoopOnce',
  'LoopRepeat',
  'LoopPingPong',
  'SRGBColorSpace',
  'NearestFilter',
  'LinearFilter',
  'DoubleSide',
  'FrontSide',
  'BackSide',
] as const;

export const BABYLON_EXPORT_SURFACE = [
  'Engine',
  'NullEngine',
  'WebGPUEngine',
  'Scene',
  'FreeCamera',
  'UniversalCamera',
  'ArcRotateCamera',
  'FollowCamera',
  'TargetCamera',
  'Vector2',
  'Vector3',
  'Vector4',
  'Matrix',
  'Quaternion',
  'TmpVectors',
  'Color3',
  'Color4',
  'Axis',
  'Space',
  'Scalar',
  'Angle',
  'Plane',
  'Viewport',
  'HemisphericLight',
  'DirectionalLight',
  'PointLight',
  'SpotLight',
  'ShadowGenerator',
  'StandardMaterial',
  'PBRMaterial',
  'PBRMetallicRoughnessMaterial',
  'MultiMaterial',
  'Texture',
  'DynamicTexture',
  'RawTexture',
  'CubeTexture',
  'HDRCubeTexture',
  'CreatePlane',
  'CreateBox',
  'CreateSphere',
  'CreateCylinder',
  'CreateGround',
  'CreateTorus',
  'CreateLines',
  'Mesh',
  'MeshBuilder',
  'TransformNode',
  'Bone',
  'Skeleton',
  'Animation',
  'AnimationGroup',
  'VertexData',
  'AssetContainer',
  'ParticleSystem',
  'ActionManager',
  'ExecuteCodeAction',
  'PointerEventTypes',
  'KeyboardEventTypes',
  'PickingInfo',
  'Ray',
  'GlowLayer',
  'HighlightLayer',
  'DefaultRenderingPipeline',
  'Sprite',
  'SpriteManager',
  'SceneLoader',
  'Tools',
] as const;

export const THREE_EXPORT_MAP: Readonly<Record<string, readonly string[]>> = Object.freeze({
  '.': THREE_EXPORT_SURFACE,
  './webgpu': Object.freeze([...THREE_EXPORT_SURFACE, 'WebGPURenderer']),
  './addons/controls/OrbitControls.js': Object.freeze(['OrbitControls']),
  './addons/controls/PointerLockControls.js': Object.freeze(['PointerLockControls']),
  './addons/controls/MapControls.js': Object.freeze(['MapControls']),
  './addons/controls/DragControls.js': Object.freeze(['DragControls']),
  './addons/controls/FlyControls.js': Object.freeze(['FlyControls']),
  './addons/loaders/GLTFLoader.js': Object.freeze(['GLTFLoader']),
  './addons/loaders/OBJLoader.js': Object.freeze(['OBJLoader']),
  './addons/loaders/STLLoader.js': Object.freeze(['STLLoader']),
  './addons/loaders/HDRLoader.js': Object.freeze(['HDRLoader']),
  './addons/loaders/RGBELoader.js': Object.freeze(['RGBELoader']),
  './addons/loaders/SVGLoader.js': Object.freeze(['SVGLoader']),
  './addons/loaders/FontLoader.js': Object.freeze(['FontLoader']),
  './addons/loaders/DDSLoader.js': Object.freeze(['DDSLoader']),
  './addons/loaders/MTLLoader.js': Object.freeze(['MTLLoader']),
  './addons/environments/RoomEnvironment.js': Object.freeze(['RoomEnvironment']),
  './addons/geometries/TextGeometry.js': Object.freeze(['TextGeometry']),
  './addons/utils/SkeletonUtils.js': Object.freeze(['clone', 'retarget', 'retargetClip']),
  './addons/utils/BufferGeometryUtils.js': Object.freeze([
    'mergeGeometries',
    'mergeVertices',
    'computeMikkTSpaceTangents',
  ]),
  './addons/postprocessing/EffectComposer.js': Object.freeze(['EffectComposer']),
  './addons/postprocessing/RenderPass.js': Object.freeze(['RenderPass']),
  './addons/postprocessing/UnrealBloomPass.js': Object.freeze(['UnrealBloomPass']),
  './addons/postprocessing/OutputPass.js': Object.freeze(['OutputPass']),
  './addons/postprocessing/ShaderPass.js': Object.freeze(['ShaderPass']),
});

const BABYLON_GUI_2D_EXPORTS = Object.freeze([
  'AdvancedDynamicTexture',
  'Button',
  'TextBlock',
  'StackPanel',
  'Grid',
  'Control',
  'Container',
  'Rectangle',
  'Ellipse',
  'Image',
  'InputText',
  'Slider',
  'Checkbox',
  'RadioButton',
  'ScrollViewer',
  'Line',
  'ColorPicker',
  'DisplayGrid',
]);

const BABYLON_GUI_3D_EXPORTS = Object.freeze([
  'GUI3DManager',
  'Control3D',
  'Container3D',
  'Button3D',
  'HolographicButton',
  'StackPanel3D',
  'PlanePanel',
  'CylinderPanel',
  'SpherePanel',
]);

const BABYLON_MATERIALS_EXPORTS = Object.freeze([
  'GridMaterial',
  'WaterMaterial',
  'SkyMaterial',
  'CellMaterial',
  'GradientMaterial',
  'TerrainMaterial',
  'SimpleMaterial',
  'NormalMaterial',
  'ShadowOnlyMaterial',
  'MixMaterial',
  'FireMaterial',
  'LavaMaterial',
  'FurMaterial',
  'TriPlanarMaterial',
]);

export const LOCAL_PACKAGE_REGISTRY: Readonly<Record<string, RegisteredPackageEntry>> = Object.freeze({
  [UNIVERSAL_SDK_PACKAGE_NAME]: Object.freeze({
    name: UNIVERSAL_SDK_PACKAGE_NAME,
    version: UNIVERSAL_SDK_VERSION,
    builtinId: UNIVERSAL_SDK_BUILTIN_ID,
    bundleId: null,
    license: 'MIT',
    transport: 'inline_sdk',
    assetPath: null,
    integrityScheme: 'versioned-surface-lock',
    exportMap: Object.freeze({ '.': UNIVERSAL_SDK_EXPORTS }),
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    peerDependencies: Object.freeze([]),
    transitiveDependencies: Object.freeze([]),
    runtimeNeeds: Object.freeze([]),
    workerSupport: 'main_thread_only',
    webgpuSupport: 'none',
    compressedTextureSupport: Object.freeze([]),
    limitations: Object.freeze([
      'detectCapabilities().webgpuApi / checkWebGpuAdapter() report browser readiness only; actual WebGPU rendering depends on the selected graphics engine and host browser adapter.',
    ]),
    compatibleWithHtmlEntry: true,
    ready: true,
    summary: 'Optional composable StudyVerse guest SDK utilities (lifecycle, store, DOM, loop, fixed step, viewport, input, audio, settings, capability detection).',
  }),
  '@studyverse/decoders': Object.freeze({
    name: '@studyverse/decoders',
    version: LOCAL_DECODER_VERSION,
    builtinId: '__builtin:@studyverse/decoders',
    bundleId: '@studyverse/decoders',
    license: 'Apache-2.0 AND MIT',
    transport: 'bundled_asset',
    assetPath: LOCAL_DECODER_PATH,
    integrityScheme: 'versioned-surface-lock',
    exportMap: Object.freeze({ '.': Object.freeze(['createDecoders', 'decodeThreeGeometry', 'decodeThreeTexture']) }),
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    peerDependencies: Object.freeze([]),
    transitiveDependencies: Object.freeze([]),
    runtimeNeeds: Object.freeze(['wasm']),
    workerSupport: 'optional_blob',
    webgpuSupport: 'conditional',
    compressedTextureSupport: Object.freeze(['ktx2-basis-etc1s', 'ktx2-basis-uastc']),
    limitations: Object.freeze([
      'Import { createWorker } from "studyverse/sdk" and call const decoders = createDecoders(url => createWorker(url)) to request a scoped Blob worker. Dispose the set on exit.',
      'Read standalone 2D Basis .ktx2 textures and Draco or Meshopt .bin buffers via StudyVerseAssets.readArrayBuffer. Strict GLB rules still apply.',
      'Use await decodeThreeTexture(decoders, THREE, renderer, bytes, {maxSize:2048}) or await decodeThreeGeometry(decoders, THREE, bytes). Dispose returned resources separately.',
      'Use await decoders.meshopt(bytes, {count,stride,mode,filter}) for a raw stream with a known layout. Provide uncompressed fallbacks on unsupported devices.',
    ]),
    compatibleWithHtmlEntry: false,
    ready: true,
    summary: 'Offline worker decoders for standalone KTX2/Basis, Draco triangle meshes and Meshopt streams. Requires WebAssembly and Blob workers.',
  }),
  playcanvas: Object.freeze({
    name: 'playcanvas',
    version: LOCAL_PLAYCANVAS_VERSION,
    builtinId: '__builtin:playcanvas',
    bundleId: 'playcanvas',
    license: 'MIT',
    transport: 'bundled_asset',
    assetPath: LOCAL_PLAYCANVAS_PATH,
    integrityScheme: 'versioned-surface-lock',
    exportMap: Object.freeze({ '.': Object.freeze([
      'Application', 'Entity', 'Asset', 'AssetRegistry', 'Scene', 'GraphNode', 'Color',
      'Vec2', 'Vec3', 'Vec4', 'Mat3', 'Mat4', 'Quat', 'BoundingBox', 'Ray', 'Mesh',
      'MeshInstance', 'StandardMaterial', 'Texture', 'RenderTarget', 'Layer', 'Camera',
      'Keyboard', 'Mouse', 'TouchDevice', 'createGraphicsDevice', 'DEVICETYPE_WEBGPU',
      'DEVICETYPE_WEBGL2', 'FILLMODE_NONE', 'FILLMODE_FILL_WINDOW', 'FILLMODE_KEEP_ASPECT',
      'RESOLUTION_AUTO', 'RESOLUTION_FIXED', 'LIGHTTYPE_DIRECTIONAL', 'LIGHTTYPE_OMNI',
      'LIGHTTYPE_SPOT', 'PROJECTION_ORTHOGRAPHIC', 'PROJECTION_PERSPECTIVE',
    ]) }),
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    peerDependencies: Object.freeze([]),
    transitiveDependencies: Object.freeze([]),
    runtimeNeeds: Object.freeze(['webgl2', 'webgpu-optional']),
    workerSupport: 'main_thread_only',
    webgpuSupport: 'conditional',
    compressedTextureSupport: Object.freeze([]),
    limitations: Object.freeze([
      'Use createGraphicsDevice(canvas, {deviceTypes:[DEVICETYPE_WEBGPU,DEVICETYPE_WEBGL2]}) for compatible scenes, then pass graphicsDevice to Application. Check deviceType before starting.',
      'Use built-in materials or native WGSL for WebGPU. Runtime shader translators, remote scripts, Ammo and external decoders are not bundled.',
      'Use a CSS-sized canvas and setCanvasResolution(RESOLUTION_AUTO) for adaptive resolution. Call app.destroy() on disposal.',
      'Cannot be combined with Three.js or Babylon.js in the same project.',
    ]),
    compatibleWithHtmlEntry: false,
    mutuallyExclusiveGroup: 'webgl-engine',
    ready: true,
    summary: 'Pinned offline PlayCanvas engine with Game Mode, WebGL 2 and conditional WebGPU support.',
  }),
  three: Object.freeze({
    name: 'three',
    version: LOCAL_THREE_VERSION,
    builtinId: '__builtin:three',
    bundleId: 'three',
    license: 'MIT',
    transport: 'bundled_asset',
    assetPath: LOCAL_THREE_PATH,
    subpathAssetPaths: Object.freeze({ './addons/': LOCAL_THREE_ADDONS_PATH, './webgpu': LOCAL_THREE_WEBGPU_PATH }),
    integrityScheme: 'versioned-surface-lock',
    exportMap: THREE_EXPORT_MAP,
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    peerDependencies: Object.freeze([]),
    transitiveDependencies: Object.freeze([]),
    runtimeNeeds: Object.freeze(['webgl2', 'webgpu-optional']),
    workerSupport: 'optional_blob',
    webgpuSupport: 'conditional',
    compressedTextureSupport: Object.freeze(['dds-webgl-extension']),
    limitations: Object.freeze([
      'Import WebGPURenderer from three/webgpu and await renderer.init() for compatible scenes. Keep WebGLRenderer for GLSL ShaderMaterial and WebGL-only addons. three/tsl is not bundled.',
      'DDSLoader supports uncompressed/DXT DDS textures via GPU extensions. Use @studyverse/decoders for standalone KTX2/Basis, Draco and Meshopt assets; EXRLoader and FBXLoader are unavailable offline.',
      'Workers inside opaque sandboxes must use Blob URLs created via URL.createObjectURL(new Blob(...)) and cannot import network scripts.',
      'Cannot be combined with PlayCanvas, @babylonjs/core or Babylon addons in the same project.',
    ]),
    compatibleWithHtmlEntry: false,
    mutuallyExclusiveGroup: 'webgl-engine',
    ready: true,
    summary: 'Pinned offline Three.js core plus optional WebGPURenderer, curated controls, loaders, environments, geometries, utilities, and postprocessing addons.',
  }),
  '@babylonjs/core': Object.freeze({
    name: '@babylonjs/core',
    version: LOCAL_BABYLON_VERSION,
    builtinId: '__builtin:@babylonjs/core',
    bundleId: '@babylonjs/core',
    license: 'Apache-2.0',
    transport: 'bundled_asset',
    assetPath: LOCAL_BABYLON_PATH,
    integrityScheme: 'versioned-surface-lock',
    exportMap: Object.freeze({ '.': BABYLON_EXPORT_SURFACE }),
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    peerDependencies: Object.freeze([]),
    transitiveDependencies: Object.freeze([]),
    runtimeNeeds: Object.freeze(['webgl2', 'webgpu-optional']),
    workerSupport: 'optional_blob',
    webgpuSupport: 'conditional',
    compressedTextureSupport: Object.freeze(['dds-webgl-extension', 'ktx2-webgl-passthrough']),
    limitations: Object.freeze([
      'Engine (WebGL 2) is primary; WebGPUEngine requires browser navigator.gpu adapter support and explicit await engine.initAsync().',
      '@babylonjs/havok native physics and @babylonjs/inspector are not bundled offline; pair with @dimforge/rapier3d-compat for 3D rigid-body physics.',
      'Only curated root symbols from @babylonjs/core are exported; arbitrary deep internal subpaths cannot be imported directly by user code.',
      'Cannot be combined with three or playcanvas in the same project.',
    ]),
    compatibleWithHtmlEntry: false,
    mutuallyExclusiveGroup: 'webgl-engine',
    ready: true,
    summary: 'Pinned offline Babylon.js core engine, cameras, lights, materials, meshes, sprites, skeletal animations, rays, and postprocesses.',
  }),
  '@babylonjs/loaders': Object.freeze({
    name: '@babylonjs/loaders',
    version: LOCAL_BABYLON_VERSION,
    builtinId: '__builtin:@babylonjs/loaders',
    bundleId: '@babylonjs/loaders',
    license: 'Apache-2.0',
    transport: 'bundled_asset',
    assetPath: LOCAL_BABYLON_LOADERS_PATH,
    integrityScheme: 'versioned-surface-lock',
    exportMap: Object.freeze({
      '.': Object.freeze(['GLTFFileLoader', 'OBJFileLoader', 'STLFileLoader']),
      './glTF': Object.freeze(['GLTFFileLoader']),
      './glTF/index.js': Object.freeze(['GLTFFileLoader']),
      './STL': Object.freeze(['STLFileLoader']),
      './STL/index.js': Object.freeze(['STLFileLoader']),
      './OBJ': Object.freeze(['OBJFileLoader']),
      './OBJ/index.js': Object.freeze(['OBJFileLoader']),
    }),
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    peerDependencies: Object.freeze(['@babylonjs/core']),
    transitiveDependencies: Object.freeze(['@babylonjs/core']),
    runtimeNeeds: Object.freeze(['webgl2']),
    workerSupport: 'main_thread_only',
    webgpuSupport: 'conditional',
    compressedTextureSupport: Object.freeze([]),
    limitations: Object.freeze([
      'Supports GLB/GLTF, OBJ, and STL loaders only; FBX, USD, BVH, and SPLAT loaders are not bundled offline.',
      'Meshopt/Draco/Basis CDN decoder downloads are blocked in the offline opaque sandbox.',
    ]),
    compatibleWithHtmlEntry: false,
    ready: true,
    summary: 'Official Babylon.js glTF/GLB, OBJ, and STL model loaders registered onto @babylonjs/core SceneLoader.',
  }),
  '@babylonjs/gui': Object.freeze({
    name: '@babylonjs/gui',
    version: LOCAL_BABYLON_VERSION,
    builtinId: '__builtin:@babylonjs/gui',
    bundleId: '@babylonjs/gui',
    license: 'Apache-2.0',
    transport: 'bundled_asset',
    assetPath: LOCAL_BABYLON_GUI_PATH,
    integrityScheme: 'versioned-surface-lock',
    exportMap: Object.freeze({
      '.': Object.freeze([...BABYLON_GUI_2D_EXPORTS, ...BABYLON_GUI_3D_EXPORTS]),
      './2D': BABYLON_GUI_2D_EXPORTS,
      './2D/index.js': BABYLON_GUI_2D_EXPORTS,
      './3D': BABYLON_GUI_3D_EXPORTS,
      './3D/index.js': BABYLON_GUI_3D_EXPORTS,
    }),
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    peerDependencies: Object.freeze(['@babylonjs/core']),
    transitiveDependencies: Object.freeze(['@babylonjs/core']),
    runtimeNeeds: Object.freeze(['webgl2']),
    workerSupport: 'main_thread_only',
    webgpuSupport: 'conditional',
    compressedTextureSupport: Object.freeze([]),
    limitations: Object.freeze([
      'GUI XML layout fetching from external URLs is disallowed in the offline sandbox; build UI trees programmatically.',
    ]),
    compatibleWithHtmlEntry: false,
    ready: true,
    summary: 'Official Babylon.js 2D and 3D scene GUI library with controls, containers, sliders, and spatial panels.',
  }),
  '@babylonjs/materials': Object.freeze({
    name: '@babylonjs/materials',
    version: LOCAL_BABYLON_VERSION,
    builtinId: '__builtin:@babylonjs/materials',
    bundleId: '@babylonjs/materials',
    license: 'Apache-2.0',
    transport: 'bundled_asset',
    assetPath: LOCAL_BABYLON_MATERIALS_PATH,
    integrityScheme: 'versioned-surface-lock',
    exportMap: Object.freeze({
      '.': BABYLON_MATERIALS_EXPORTS,
      './cell': Object.freeze(['CellMaterial']),
      './cell/index.js': Object.freeze(['CellMaterial']),
      './fire': Object.freeze(['FireMaterial']),
      './fire/index.js': Object.freeze(['FireMaterial']),
      './fur': Object.freeze(['FurMaterial']),
      './fur/index.js': Object.freeze(['FurMaterial']),
      './gradient': Object.freeze(['GradientMaterial']),
      './gradient/index.js': Object.freeze(['GradientMaterial']),
      './grid': Object.freeze(['GridMaterial']),
      './grid/index.js': Object.freeze(['GridMaterial']),
      './lava': Object.freeze(['LavaMaterial']),
      './lava/index.js': Object.freeze(['LavaMaterial']),
      './mix': Object.freeze(['MixMaterial']),
      './mix/index.js': Object.freeze(['MixMaterial']),
      './normal': Object.freeze(['NormalMaterial']),
      './normal/index.js': Object.freeze(['NormalMaterial']),
      './shadowOnly': Object.freeze(['ShadowOnlyMaterial']),
      './shadowOnly/index.js': Object.freeze(['ShadowOnlyMaterial']),
      './simple': Object.freeze(['SimpleMaterial']),
      './simple/index.js': Object.freeze(['SimpleMaterial']),
      './sky': Object.freeze(['SkyMaterial']),
      './sky/index.js': Object.freeze(['SkyMaterial']),
      './terrain': Object.freeze(['TerrainMaterial']),
      './terrain/index.js': Object.freeze(['TerrainMaterial']),
      './triPlanar': Object.freeze(['TriPlanarMaterial']),
      './triPlanar/index.js': Object.freeze(['TriPlanarMaterial']),
      './water': Object.freeze(['WaterMaterial']),
      './water/index.js': Object.freeze(['WaterMaterial']),
    }),
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    peerDependencies: Object.freeze(['@babylonjs/core']),
    transitiveDependencies: Object.freeze(['@babylonjs/core']),
    runtimeNeeds: Object.freeze(['webgl2']),
    workerSupport: 'main_thread_only',
    webgpuSupport: 'conditional',
    compressedTextureSupport: Object.freeze([]),
    limitations: Object.freeze([
      'Complex multi-pass shader materials such as WaterMaterial allocate internal render targets; respect device max textures and viewport budgets.',
    ]),
    compatibleWithHtmlEntry: false,
    ready: true,
    summary: 'Official Babylon.js procedural and shader materials library (Grid, Sky, Water, Cell, Gradient, Terrain, Simple, Normal, ShadowOnly, Mix, Fire, Lava, Fur, TriPlanar).',
  }),
  'pixi.js': Object.freeze({
    name: 'pixi.js',
    version: LOCAL_PIXI_VERSION,
    builtinId: '__builtin:pixi.js',
    bundleId: 'pixi.js',
    license: 'MIT',
    transport: 'bundled_asset',
    assetPath: LOCAL_PIXI_PATH,
    integrityScheme: 'versioned-surface-lock',
    exportMap: Object.freeze({
      '.': Object.freeze(['Application', 'Container', 'Sprite', 'Graphics', 'Text', 'Texture', 'AnimatedSprite', 'TilingSprite', 'BlurFilter', 'ColorMatrixFilter']),
    }),
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    peerDependencies: Object.freeze([]),
    transitiveDependencies: Object.freeze([]),
    runtimeNeeds: Object.freeze(['canvas2d', 'webgl2', 'webgpu-optional']),
    workerSupport: 'optional_blob',
    webgpuSupport: 'conditional',
    compressedTextureSupport: Object.freeze(['dds-webgl-extension']),
    limitations: Object.freeze([
      'Bundled with pixi.js/unsafe-eval shader polyfill so WebGL/WebGL2 runs safely without CSP unsafe-eval.',
      'SVG Assets.load() from remote URLs is disabled; load validated project SVG/image URLs through window.StudyVerseAssets.',
    ]),
    compatibleWithHtmlEntry: false,
    ready: true,
    summary: 'Pinned offline PixiJS v8 2D WebGL2/Canvas/conditional-WebGPU renderer packaged with CSP-safe unsafe-eval polyfills.',
  }),
  'matter-js': Object.freeze({
    name: 'matter-js',
    version: LOCAL_MATTER_VERSION,
    builtinId: '__builtin:matter-js',
    bundleId: 'matter-js',
    license: 'MIT',
    transport: 'bundled_asset',
    assetPath: LOCAL_MATTER_PATH,
    integrityScheme: 'versioned-surface-lock',
    exportMap: Object.freeze({
      '.': Object.freeze(['Engine', 'World', 'Composite', 'Bodies', 'Body', 'Constraint', 'Events', 'Vector', 'Runner', 'Query']),
    }),
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    peerDependencies: Object.freeze([]),
    transitiveDependencies: Object.freeze([]),
    runtimeNeeds: Object.freeze([]),
    workerSupport: 'optional_blob',
    webgpuSupport: 'none',
    compressedTextureSupport: Object.freeze([]),
    limitations: Object.freeze([
      'Single-precision 2D CPU rigid-body solver; prefer createFixedStep() for deterministic frame pacing.',
    ]),
    compatibleWithHtmlEntry: false,
    ready: true,
    summary: 'Pinned offline Matter.js 2D rigid-body physics engine.',
  }),
  howler: Object.freeze({
    name: 'howler',
    version: LOCAL_HOWLER_VERSION,
    builtinId: '__builtin:howler',
    bundleId: 'howler',
    license: 'MIT',
    transport: 'bundled_asset',
    assetPath: LOCAL_HOWLER_PATH,
    integrityScheme: 'versioned-surface-lock',
    exportMap: Object.freeze({
      '.': Object.freeze(['Howl', 'Howler']),
    }),
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    peerDependencies: Object.freeze([]),
    transitiveDependencies: Object.freeze([]),
    runtimeNeeds: Object.freeze(['audio']),
    workerSupport: 'main_thread_only',
    webgpuSupport: 'none',
    compressedTextureSupport: Object.freeze([]),
    limitations: Object.freeze([
      'Playback inside iframes requires a prior user gesture; bind Howl playback sources to scoped Blob/Data URLs resolved from StudyVerseAssets.',
      'OGG/FLAC playback depends on host browser codec support.',
    ]),
    compatibleWithHtmlEntry: false,
    ready: true,
    summary: 'Pinned offline Howler.js Web Audio / HTML5 audio manager.',
  }),
  '@dimforge/rapier2d-compat': Object.freeze({
    name: '@dimforge/rapier2d-compat',
    version: LOCAL_RAPIER2D_VERSION,
    builtinId: '__builtin:@dimforge/rapier2d-compat',
    bundleId: '@dimforge/rapier2d-compat',
    license: 'Apache-2.0',
    transport: 'bundled_asset',
    assetPath: LOCAL_RAPIER2D_PATH,
    integrityScheme: 'versioned-surface-lock',
    exportMap: Object.freeze({
      '.': Object.freeze(['init', 'World', 'RigidBodyDesc', 'ColliderDesc', 'JointData', 'EventQueue', 'Vector2', 'version']),
    }),
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    peerDependencies: Object.freeze([]),
    transitiveDependencies: Object.freeze([]),
    runtimeNeeds: Object.freeze(['wasm']),
    workerSupport: 'main_thread_only',
    webgpuSupport: 'none',
    compressedTextureSupport: Object.freeze([]),
    limitations: Object.freeze([
      'Requires awaiting RAPIER.init() before instantiating World or bodies.',
      'Enables scoped script-src wasm-unsafe-eval in the guest CSP; cannot run in the same project as @dimforge/rapier3d-compat.',
      'Pinned WASM runtime executes on the guest main thread.',
    ]),
    compatibleWithHtmlEntry: false,
    mutuallyExclusiveGroup: 'rapier-physics',
    ready: true,
    summary: 'Pinned offline Rapier 2D physics (WASM, requires await init() and scoped wasm-unsafe-eval CSP).',
  }),
  '@dimforge/rapier3d-compat': Object.freeze({
    name: '@dimforge/rapier3d-compat',
    version: LOCAL_RAPIER3D_VERSION,
    builtinId: '__builtin:@dimforge/rapier3d-compat',
    bundleId: '@dimforge/rapier3d-compat',
    license: 'Apache-2.0',
    transport: 'bundled_asset',
    assetPath: LOCAL_RAPIER3D_PATH,
    integrityScheme: 'versioned-surface-lock',
    exportMap: Object.freeze({
      '.': Object.freeze(['init', 'World', 'RigidBodyDesc', 'ColliderDesc', 'JointData', 'EventQueue', 'Vector3', 'version']),
    }),
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    peerDependencies: Object.freeze([]),
    transitiveDependencies: Object.freeze([]),
    runtimeNeeds: Object.freeze(['wasm']),
    workerSupport: 'main_thread_only',
    webgpuSupport: 'none',
    compressedTextureSupport: Object.freeze([]),
    limitations: Object.freeze([
      'Requires awaiting RAPIER.init() before instantiating World or bodies.',
      'Enables scoped script-src wasm-unsafe-eval in the guest CSP; cannot run in the same project as @dimforge/rapier2d-compat.',
      'Pinned WASM runtime executes on the guest main thread; synchronize transforms explicitly with Three.js or Babylon.js.',
    ]),
    compatibleWithHtmlEntry: false,
    mutuallyExclusiveGroup: 'rapier-physics',
    ready: true,
    summary: 'Pinned offline Rapier 3D physics (WASM, requires await init() and scoped wasm-unsafe-eval CSP).',
  }),
});

export function listRegisteredPackages(): RegisteredPackageEntry[] {
  return Object.values(LOCAL_PACKAGE_REGISTRY).sort((a, b) => a.name.localeCompare(b.name));
}

export function getRegisteredPackage(name: string): RegisteredPackageEntry | null {
  return Object.hasOwn(LOCAL_PACKAGE_REGISTRY, name) ? LOCAL_PACKAGE_REGISTRY[name] : null;
}

export function isRelativeOrLocalPathSpecifier(specifier: string): boolean {
  const s = specifier.trim();
  return s.startsWith('./') || s.startsWith('../') || s.startsWith('src/');
}

export function parseBarePackageSpecifier(specifier: string): { packageName: string; subpath: string } | null {
  const s = specifier.trim();
  if (!s || s.startsWith('./') || s.startsWith('../') || s.startsWith('/')) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) return null;
  if (s.startsWith('@')) {
    const parts = s.split('/');
    if (parts.length < 2 || !parts[1]) return null;
    const pkg = `${parts[0]}/${parts[1]}`;
    const rest = parts.slice(2).join('/');
    return { packageName: pkg, subpath: rest ? `./${rest}` : '.' };
  }
  const slash = s.indexOf('/');
  if (slash === -1) {
    return { packageName: s, subpath: '.' };
  }
  if (s === UNIVERSAL_SDK_PACKAGE_NAME || s.startsWith(`${UNIVERSAL_SDK_PACKAGE_NAME}/`)) {
    const rest = s.slice(UNIVERSAL_SDK_PACKAGE_NAME.length).replace(/^\/+/, '');
    return { packageName: UNIVERSAL_SDK_PACKAGE_NAME, subpath: rest ? `./${rest}` : '.' };
  }
  return {
    packageName: s.slice(0, slash),
    subpath: `./${s.slice(slash + 1)}`,
  };
}

export interface PackageResolutionResult {
  readonly ok: boolean;
  readonly pkg: RegisteredPackageEntry | null;
  readonly subpath: string | null;
  readonly builtinId: string | null;
  readonly requiredBundleIds: readonly PackageBundleId[];
  readonly reason: string | null;
}

export interface PackageResolutionOptions {
  allowThree?: boolean;
  allowBabylon?: boolean;
  allowBundledPackages?: boolean;
  isHtmlEntry?: boolean;
}

const KNOWN_UNSUPPORTED_SPECIFIER_HINTS: Readonly<Record<string, string>> = Object.freeze({
  'three/addons/loaders/KTX2Loader.js': 'Use decodeThreeTexture from @studyverse/decoders for local 2D KTX2/Basis textures. Do not fetch external transcoders.',
  'three/addons/loaders/DRACOLoader.js': 'Use decodeThreeGeometry from @studyverse/decoders with standalone Draco triangle data in a .bin asset. Compressed GLB is not supported.',
  'three/addons/libs/meshopt_decoder.module.js': 'Use createDecoders from @studyverse/decoders for standalone Meshopt streams. Do not embed EXT_meshopt_compression in strict GLB.',
  'three/addons/loaders/FBXLoader.js': 'FBXLoader is not supported. Convert models to GLB/GLTF, OBJ, or STL.',
  'three/addons/loaders/EXRLoader.js': 'EXRLoader is not bundled offline. Use Radiance HDR (.hdr) via HDRLoader or RGBELoader.',
  'three/tsl': 'Three.js TSL is not bundled offline. Use built-in materials or WebGLRenderer with GLSL ShaderMaterial from "three".',
  '@babylonjs/loaders/FBX': 'FBX loader is not bundled offline. Convert models to GLB/GLTF, OBJ, or STL.',
  '@babylonjs/loaders/FBX/index.js': 'FBX loader is not bundled offline. Convert models to GLB/GLTF, OBJ, or STL.',
  '@babylonjs/loaders/USD': 'USD/USDZ loader is not bundled offline. Convert models to GLB/GLTF, OBJ, or STL.',
  '@babylonjs/loaders/USD/index.js': 'USD/USDZ loader is not bundled offline. Convert models to GLB/GLTF, OBJ, or STL.',
  '@babylonjs/loaders/BVH': 'BVH motion loader is not bundled offline. Bake skeletal animations into GLB/GLTF.',
  '@babylonjs/loaders/BVH/index.js': 'BVH motion loader is not bundled offline. Bake skeletal animations into GLB/GLTF.',
  '@babylonjs/loaders/SPLAT': 'Gaussian splat loader is not bundled offline.',
  '@babylonjs/loaders/SPLAT/index.js': 'Gaussian splat loader is not bundled offline.',
  '@babylonjs/havok': '@babylonjs/havok is not bundled offline. Use "@dimforge/rapier3d-compat" for 3D rigid-body physics.',
  '@babylonjs/inspector': '@babylonjs/inspector is not bundled in the guest sandbox.',
  '@babylonjs/procedural-textures': '@babylonjs/procedural-textures is not bundled offline. Use "@babylonjs/materials" or CanvasTexture/DynamicTexture.',
  'cannon-es': 'cannon-es is not installed. Use "@dimforge/rapier3d-compat" for 3D physics.',
});

export function resolvePackageSpecifier(
  specifier: string,
  options: PackageResolutionOptions = {}
): PackageResolutionResult {
  const trimmed = specifier.trim();
  if (!trimmed) {
    return {
      ok: false,
      pkg: null,
      subpath: null,
      builtinId: null,
      requiredBundleIds: [],
      reason: 'Empty module specifier.',
    };
  }

  if (/^(https?:|data:|blob:|file:|node:)/i.test(trimmed)) {
    return {
      ok: false,
      pkg: null,
      subpath: null,
      builtinId: null,
      requiredBundleIds: [],
      reason: `External or network import "${trimmed}" is disallowed offline. Only local project modules and bundled offline packages are permitted.`,
    };
  }

  if (Object.hasOwn(KNOWN_UNSUPPORTED_SPECIFIER_HINTS, trimmed)) {
    return {
      ok: false,
      pkg: null,
      subpath: null,
      builtinId: null,
      requiredBundleIds: [],
      reason: KNOWN_UNSUPPORTED_SPECIFIER_HINTS[trimmed],
    };
  }

  const parsed = parseBarePackageSpecifier(trimmed);
  if (!parsed) {
    return {
      ok: false,
      pkg: null,
      subpath: null,
      builtinId: null,
      requiredBundleIds: [],
      reason: `Package "${trimmed}" is not a valid bundled package specifier.`,
    };
  }

  const pkg = getRegisteredPackage(parsed.packageName);
  if (!pkg || !pkg.ready) {
    return {
      ok: false,
      pkg: null,
      subpath: null,
      builtinId: null,
      requiredBundleIds: [],
      reason: `Package "${trimmed}" is not installed in the offline package registry (no CDN fallback). Registered packages: ${listRegisteredPackages()
        .map((p) => `${p.name}@${p.version}`)
        .join(', ')}.`,
    };
  }

  if (!Object.hasOwn(pkg.exportMap, parsed.subpath)) {
    const supported = Object.keys(pkg.exportMap)
      .map((sub) => (sub === '.' ? pkg.name : `${pkg.name}/${sub.slice(2)}`))
      .join(', ');
    return {
      ok: false,
      pkg,
      subpath: parsed.subpath,
      builtinId: null,
      requiredBundleIds: [],
      reason: `Subpath "${trimmed}" is not exported by offline package "${pkg.name}@${pkg.version}". Supported entrypoints: ${supported}.`,
    };
  }

  if (options.isHtmlEntry && !pkg.compatibleWithHtmlEntry) {
    return {
      ok: false,
      pkg,
      subpath: parsed.subpath,
      builtinId: null,
      requiredBundleIds: [],
      reason: `Package "${pkg.name}" requires a Vanilla JavaScript (.js) entry file rather than an HTML entry.`,
    };
  }

  if (pkg.transport === 'bundled_asset' && options.allowBundledPackages === false) {
    return {
      ok: false,
      pkg,
      subpath: parsed.subpath,
      builtinId: null,
      requiredBundleIds: [],
      reason: `Package "${pkg.name}" bundle must be prepared before compiling this project.`,
    };
  }

  if (pkg.name === 'three' && options.allowThree === false) {
    return {
      ok: false,
      pkg,
      subpath: parsed.subpath,
      builtinId: null,
      requiredBundleIds: [],
      reason: 'Three.js bundle must be prepared before compiling this project.',
    };
  }

  const isBabylonPkg =
    pkg.name === '@babylonjs/core' ||
    pkg.name === '@babylonjs/loaders' ||
    pkg.name === '@babylonjs/gui' ||
    pkg.name === '@babylonjs/materials';
  if (isBabylonPkg && options.allowBabylon === false) {
    return {
      ok: false,
      pkg,
      subpath: parsed.subpath,
      builtinId: null,
      requiredBundleIds: [],
      reason: 'Babylon.js bundle must be prepared before compiling this project.',
    };
  }

  const builtinId =
    parsed.subpath === '.' ? pkg.builtinId : `__builtin:${pkg.name}/${parsed.subpath.slice(2)}`;

  const bundleIds: PackageBundleId[] = [];
  if (pkg.bundleId) {
    bundleIds.push(pkg.bundleId);
  }
  if (pkg.name === 'three' && parsed.subpath === './webgpu') {
    bundleIds.push('three/webgpu');
  }
  if (pkg.name === 'three' && parsed.subpath.startsWith('./addons/')) {
    bundleIds.push('three/addons');
  }
  for (const peerName of pkg.peerDependencies) {
    const peer = getRegisteredPackage(peerName);
    if (peer?.bundleId) {
      bundleIds.push(peer.bundleId);
    }
  }

  return {
    ok: true,
    pkg,
    subpath: parsed.subpath,
    builtinId,
    requiredBundleIds: Array.from(new Set(bundleIds)),
    reason: null,
  };
}
