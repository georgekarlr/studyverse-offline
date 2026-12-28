import {
  LOCAL_DECODER_PATH,
  LOCAL_DECODER_VERSION,
  LOCAL_HOWLER_PATH,
  LOCAL_HOWLER_VERSION,
  LOCAL_MATTER_PATH,
  LOCAL_MATTER_VERSION,
  LOCAL_PLAYCANVAS_PATH,
  LOCAL_PLAYCANVAS_VERSION,
  LOCAL_RAPIER2D_PATH,
  LOCAL_RAPIER2D_VERSION,
  LOCAL_RAPIER3D_PATH,
  LOCAL_RAPIER3D_VERSION,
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
    exportMap: Object.freeze({ '.': Object.freeze(['createDecoders']) }),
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
      'Application', 'Entity', 'Sprite', 'TextureAtlas', 'SpriteComponent', 'SPRITE_RENDERMODE_SIMPLE',
      'ParticleSystemComponent', 'ParticleEmitter', 'CameraFrame', 'PostEffect', 'PostEffectQueue',
      'ShaderMaterial', 'RenderPass', 'RenderPassForward', 'RenderPassShaderQuad', 'AnimComponent',
      'BLEND_ADDITIVE', 'BLEND_NORMAL', 'LAYERID_WORLD', 'Asset', 'AssetRegistry', 'Scene', 'GraphNode', 'Color',
      'Vec2', 'Vec3', 'Vec4', 'Mat3', 'Mat4', 'Quat', 'BoundingBox', 'BoundingSphere', 'Frustum', 'Ray', 'Mesh',
      'VertexBuffer', 'VertexFormat', 'BUFFER_DYNAMIC', 'BUFFER_STATIC', 'BUFFER_STREAM',
      'OFFSCREENUPDATE_FULL', 'OFFSCREENUPDATE_STATE', 'OFFSCREENUPDATE_NONE',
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
    ]),
    compatibleWithHtmlEntry: false,
    ready: true,
    summary: 'Render 2D and 3D scenes and effects with PlayCanvas. Use accessible HTML for controls, menus and study questions.',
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
      'Pinned WASM runtime executes on the guest main thread; synchronize transforms explicitly with PlayCanvas.',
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
  allowBundledPackages?: boolean;
  isHtmlEntry?: boolean;
}

const KNOWN_UNSUPPORTED_SPECIFIER_HINTS: Readonly<Record<string, string>> = Object.freeze({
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
