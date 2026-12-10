import { LOCAL_BABYLON_PATH, LOCAL_BABYLON_VERSION } from '../localBabylonBundle';
import { LOCAL_THREE_PATH, LOCAL_THREE_VERSION } from '../localThreeBundle';
import {
  LOCAL_BABYLON_GUI_PATH,
  LOCAL_BABYLON_LOADERS_PATH,
  LOCAL_BABYLON_MATERIALS_PATH,
  LOCAL_HOWLER_PATH,
  LOCAL_HOWLER_VERSION,
  LOCAL_MATTER_PATH,
  LOCAL_MATTER_VERSION,
  LOCAL_PIXI_PATH,
  LOCAL_PIXI_VERSION,
  LOCAL_RAPIER2D_PATH,
  LOCAL_RAPIER2D_VERSION,
  LOCAL_RAPIER3D_PATH,
  LOCAL_RAPIER3D_VERSION,
  LOCAL_THREE_ADDONS_PATH,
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
  './addons/controls/OrbitControls.js': Object.freeze(['OrbitControls']),
  './addons/controls/PointerLockControls.js': Object.freeze(['PointerLockControls']),
  './addons/controls/MapControls.js': Object.freeze(['MapControls']),
  './addons/controls/DragControls.js': Object.freeze(['DragControls']),
  './addons/loaders/GLTFLoader.js': Object.freeze(['GLTFLoader']),
  './addons/loaders/OBJLoader.js': Object.freeze(['OBJLoader']),
  './addons/loaders/STLLoader.js': Object.freeze(['STLLoader']),
  './addons/loaders/HDRLoader.js': Object.freeze(['HDRLoader']),
  './addons/loaders/RGBELoader.js': Object.freeze(['RGBELoader']),
  './addons/loaders/SVGLoader.js': Object.freeze(['SVGLoader']),
  './addons/loaders/FontLoader.js': Object.freeze(['FontLoader']),
  './addons/loaders/DDSLoader.js': Object.freeze(['DDSLoader']),
  './addons/loaders/MTLLoader.js': Object.freeze(['MTLLoader']),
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
    compatibleWithHtmlEntry: true,
    ready: true,
    summary: 'Optional composable StudyVerse guest SDK utilities (lifecycle, store, DOM, loop, fixed step, viewport, input, audio, settings, capability detection).',
  }),
  three: Object.freeze({
    name: 'three',
    version: LOCAL_THREE_VERSION,
    builtinId: '__builtin:three',
    bundleId: 'three',
    license: 'MIT',
    transport: 'bundled_asset',
    assetPath: LOCAL_THREE_PATH,
    subpathAssetPaths: Object.freeze({ './addons/': LOCAL_THREE_ADDONS_PATH }),
    integrityScheme: 'versioned-surface-lock',
    exportMap: THREE_EXPORT_MAP,
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    peerDependencies: Object.freeze([]),
    transitiveDependencies: Object.freeze([]),
    runtimeNeeds: Object.freeze(['webgl2', 'webgpu-optional']),
    compatibleWithHtmlEntry: false,
    mutuallyExclusiveGroup: 'webgl-engine',
    ready: true,
    summary: 'Pinned offline Three.js core plus curated controls, loaders, geometries, utilities, and postprocessing addons.',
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
    compatibleWithHtmlEntry: false,
    mutuallyExclusiveGroup: 'webgl-engine',
    ready: true,
    summary: 'Pinned offline Babylon.js core engine, cameras, lights, materials, meshes, sprites, particles, rays, and postprocesses.',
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
    compatibleWithHtmlEntry: false,
    ready: true,
    summary: 'Official Babylon.js glTF/GLB, OBJ, and STL model loaders.',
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
      '.': Object.freeze(['AdvancedDynamicTexture', 'Button', 'TextBlock', 'StackPanel', 'Grid', 'Control', 'GUI3DManager', 'Button3D', 'HolographicButton', 'StackPanel3D']),
      './2D': Object.freeze(['AdvancedDynamicTexture', 'Button', 'TextBlock', 'StackPanel', 'Grid', 'Control']),
      './2D/index.js': Object.freeze(['AdvancedDynamicTexture', 'Button', 'TextBlock', 'StackPanel', 'Grid', 'Control']),
      './3D': Object.freeze(['GUI3DManager', 'Button3D', 'HolographicButton', 'StackPanel3D']),
      './3D/index.js': Object.freeze(['GUI3DManager', 'Button3D', 'HolographicButton', 'StackPanel3D']),
    }),
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    peerDependencies: Object.freeze(['@babylonjs/core']),
    transitiveDependencies: Object.freeze(['@babylonjs/core']),
    runtimeNeeds: Object.freeze(['webgl2']),
    compatibleWithHtmlEntry: false,
    ready: true,
    summary: 'Official Babylon.js 2D and 3D scene GUI library.',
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
      '.': Object.freeze(['GridMaterial', 'WaterMaterial', 'SkyMaterial', 'CellMaterial', 'GradientMaterial', 'TerrainMaterial']),
    }),
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    peerDependencies: Object.freeze(['@babylonjs/core']),
    transitiveDependencies: Object.freeze(['@babylonjs/core']),
    runtimeNeeds: Object.freeze(['webgl2']),
    compatibleWithHtmlEntry: false,
    ready: true,
    summary: 'Official Babylon.js procedural and shader materials library (Grid, Sky, Water, Cell, Gradient, Terrain).',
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
    compatibleWithHtmlEntry: false,
    ready: true,
    summary: 'Pinned offline PixiJS v8 2D WebGL2/Canvas renderer packaged with CSP-safe unsafe-eval polyfills.',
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
  'three/addons/loaders/KTX2Loader.js': 'KTX2/Basis transcoding requires an offline WASM transcoder and worker integration that is not ready. Use PNG/WebP or compatible DDS textures.',
  'three/webgpu': 'Three.js WebGPU backend is not bundled offline. Import from "three" and check detectCapabilities().webgpuApi from "studyverse/sdk".',
  'three/tsl': 'Three.js TSL/WebGPU shading language is not bundled offline. Use GLSL ShaderMaterial from "three".',
  '@babylonjs/havok': '@babylonjs/havok is not bundled offline. Use "@dimforge/rapier3d-compat" for 3D rigid-body physics.',
  '@babylonjs/inspector': '@babylonjs/inspector debug UI is not bundled in the guest sandbox.',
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
