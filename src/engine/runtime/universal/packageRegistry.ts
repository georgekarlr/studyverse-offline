import { PLAYCANVAS_BUILTIN_ID } from '../localEngineBundle';
import {
  LOCAL_PLAYCANVAS_PATH,
  LOCAL_PLAYCANVAS_VERSION,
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
  readonly ready: boolean;
  readonly summary: string;
}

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
      'Use detectCapabilities(app.graphicsDevice) after device creation. webgpuApi indicates browser API availability only.',
    ]),
    compatibleWithHtmlEntry: true,
    ready: true,
    summary: 'Optional composable StudyVerse guest SDK utilities (lifecycle, store, DOM, loop, fixed step, viewport, settings, capability detection).',
  }),
  playcanvas: Object.freeze({
    name: 'playcanvas',
    version: LOCAL_PLAYCANVAS_VERSION,
    builtinId: PLAYCANVAS_BUILTIN_ID,
    bundleId: 'playcanvas',
    license: 'MIT',
    transport: 'bundled_asset',
    assetPath: LOCAL_PLAYCANVAS_PATH,
    integrityScheme: 'versioned-surface-lock',
    exportMap: Object.freeze({ '.': Object.freeze([
      'Application', 'AppBase', 'AppOptions', 'BatchManager', 'Entity', 'Sprite', 'TextureAtlas', 'SpriteComponent', 'SPRITE_RENDERMODE_SIMPLE',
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
    ]) }),
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    peerDependencies: Object.freeze([]),
    transitiveDependencies: Object.freeze([]),
    runtimeNeeds: Object.freeze(['webgl2', 'webgpu-optional']),
    workerSupport: 'main_thread_only',
    webgpuSupport: 'conditional',
    compressedTextureSupport: Object.freeze(['dds-dxt1', 'dds-dxt3', 'dds-dxt5']),
    limitations: Object.freeze([
      'Use createGraphicsDevice(canvas, {deviceTypes:[DEVICETYPE_WEBGPU,DEVICETYPE_WEBGL2]}) for compatible scenes, then pass the device to createPlayCanvasApp(pc, canvas, {graphicsDevice, profile}) from studyverse/sdk. Check deviceType before starting.',
      'Use built-in materials or native WGSL for WebGPU. Runtime shader translators, remote scripts, Ammo and external decoders are not bundled.',
      'Use a CSS-sized canvas. Let observeViewport manage resolution when setting pixel limits. Otherwise use setCanvasResolution(RESOLUTION_AUTO) for automatic sizing. Call app.destroy() on disposal.',
    ]),
    compatibleWithHtmlEntry: false,
    ready: true,
    summary: 'Render 2D and 3D scenes and effects with PlayCanvas. Use accessible HTML for controls, menus and study questions.',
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
  allowBundledPackages?: boolean;
  isHtmlEntry?: boolean;
}

const KNOWN_UNSUPPORTED_SPECIFIER_HINTS: Readonly<Record<string, string>> = Object.freeze({
  'cannon-es': 'cannon-es is not installed. Use PlayCanvas bounds and fixed-step movement.',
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

  if (/^(?:matter-js|@dimforge\/rapier[23]d-compat|@studyverse\/decoders)(?:\/|$)/.test(trimmed)) {
    return {
      ok: false, pkg: null, subpath: null, builtinId: null, requiredBundleIds: [],
      reason: trimmed.startsWith('@studyverse/decoders')
        ? 'The decoder package was retired. Export uncompressed GLB models and raster or DDS textures for PlayCanvas before importing.'
        : 'This physics package was retired. Use PlayCanvas bounds and fixed-step movement for collisions.',
    };
  }

  if (/^howler(?:\/|$)/.test(trimmed)) {
    return {
      ok: false, pkg: null, subpath: null, builtinId: null, requiredBundleIds: [],
      reason: 'Howler was retired. Load local clips with StudyVerseAssets.loadSound(app, path) and play them with a PlayCanvas sound component.',
    };
  }

  if (/^(?:three|@babylonjs|pixi\.js)(?:\/|$)/.test(trimmed)) {
    return {
      ok: false, pkg: null, subpath: null, builtinId: null, requiredBundleIds: [],
      reason: 'This project imports a retired game engine. Port the project to PlayCanvas before running it.',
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

  const builtinId =
    parsed.subpath === '.' ? pkg.builtinId : `__builtin:${pkg.name}/${parsed.subpath.slice(2)}`;

  const bundleIds: PackageBundleId[] = [];
  if (pkg.bundleId) {
    bundleIds.push(pkg.bundleId);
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
