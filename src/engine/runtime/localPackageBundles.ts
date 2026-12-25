import { createLocalEngineCapability, type LocalEngineBundle } from './localEngineBundle';
import {
  loadLocalThreeBundle,
  localThreeModuleFactory,
  LOCAL_THREE_PATH,
  LOCAL_THREE_VERSION,
  type LocalThreeBundle,
} from './localThreeBundle';
import {
  loadLocalBabylonBundle,
  localBabylonModuleFactory,
  LOCAL_BABYLON_PATH,
  LOCAL_BABYLON_VERSION,
  type LocalBabylonBundle,
} from './localBabylonBundle';
import { verifyOfflinePackageAssets } from '../../pwa/pwaRegistration';

export const LOCAL_THREE_ADDONS_PATH = '/assets/studyverse-three-addons-0.183.2.js';
export const LOCAL_THREE_WEBGPU_PATH = '/assets/studyverse-three-webgpu-0.183.2.js';
export const LOCAL_DECODER_VERSION = LOCAL_THREE_VERSION;
export const LOCAL_DECODER_PATH = '/assets/studyverse-decoders-0.183.2.js';
export const LOCAL_PLAYCANVAS_VERSION = '2.10.0';
export const LOCAL_PLAYCANVAS_PATH = '/assets/studyverse-playcanvas-2.10.0.js';
export const LOCAL_BABYLON_ADDONS_VERSION = LOCAL_BABYLON_VERSION;
export const LOCAL_BABYLON_LOADERS_PATH = '/assets/studyverse-babylon-loaders-9.32.0.js';
export const LOCAL_BABYLON_GUI_PATH = '/assets/studyverse-babylon-gui-9.32.0.js';
export const LOCAL_BABYLON_MATERIALS_PATH = '/assets/studyverse-babylon-materials-9.32.0.js';

export const LOCAL_PIXI_VERSION = '8.23.0';
export const LOCAL_PIXI_PATH = '/assets/studyverse-pixi-8.23.0.js';

export const LOCAL_MATTER_VERSION = '0.20.0';
export const LOCAL_MATTER_PATH = '/assets/studyverse-matter-0.20.0.js';

export const LOCAL_HOWLER_VERSION = '2.2.4';
export const LOCAL_HOWLER_PATH = '/assets/studyverse-howler-2.2.4.js';

export const LOCAL_RAPIER2D_VERSION = '0.21.0';
export const LOCAL_RAPIER2D_PATH = '/assets/studyverse-rapier2d-0.21.0.js';

export const LOCAL_RAPIER3D_VERSION = '0.21.0';
export const LOCAL_RAPIER3D_PATH = '/assets/studyverse-rapier3d-0.21.0.js';

const decoderCapability = createLocalEngineCapability({
  version: LOCAL_DECODER_VERSION,
  path: LOCAL_DECODER_PATH,
  globalName: 'StudyVerseDecoderModule',
  moduleId: '__builtin:@studyverse/decoders',
  label: 'Offline texture and geometry decoders',
  maxBytes: 2 * 1024 * 1024,
});

const threeWebGpuCapability = createLocalEngineCapability({
  version: LOCAL_THREE_VERSION,
  path: LOCAL_THREE_WEBGPU_PATH,
  globalName: 'StudyVerseThreeWebGpuModule',
  moduleId: '__builtin:three/webgpu',
  label: 'Three.js WebGPU',
  maxBytes: 4 * 1024 * 1024,
});

const playCanvasCapability = createLocalEngineCapability({
  version: LOCAL_PLAYCANVAS_VERSION,
  path: LOCAL_PLAYCANVAS_PATH,
  globalName: 'StudyVersePlayCanvasModule',
  moduleId: '__builtin:playcanvas',
  label: 'PlayCanvas',
  maxBytes: 4 * 1024 * 1024,
});

const threeAddonsCapability = createLocalEngineCapability({
  version: LOCAL_THREE_VERSION,
  path: LOCAL_THREE_ADDONS_PATH,
  globalName: 'StudyVerseThreeAddonsModule',
  moduleId: '__builtin:three/addons',
  label: 'Three.js addons',
  maxBytes: 2 * 1024 * 1024,
  peerGlobals: [{ globalName: 'StudyVerseThreeModule', moduleId: '__builtin:three' }],
});

const babylonLoadersCapability = createLocalEngineCapability({
  version: LOCAL_BABYLON_ADDONS_VERSION,
  path: LOCAL_BABYLON_LOADERS_PATH,
  globalName: 'StudyVerseBabylonLoadersModule',
  moduleId: '__builtin:@babylonjs/loaders',
  label: 'Babylon.js Loaders',
  maxBytes: 4 * 1024 * 1024,
  peerGlobals: [{ globalName: 'StudyVerseBabylonModule', moduleId: '__builtin:@babylonjs/core' }],
});

const babylonGuiCapability = createLocalEngineCapability({
  version: LOCAL_BABYLON_ADDONS_VERSION,
  path: LOCAL_BABYLON_GUI_PATH,
  globalName: 'StudyVerseBabylonGuiModule',
  moduleId: '__builtin:@babylonjs/gui',
  label: 'Babylon.js GUI',
  maxBytes: 3 * 1024 * 1024,
  peerGlobals: [{ globalName: 'StudyVerseBabylonModule', moduleId: '__builtin:@babylonjs/core' }],
});

const babylonMaterialsCapability = createLocalEngineCapability({
  version: LOCAL_BABYLON_ADDONS_VERSION,
  path: LOCAL_BABYLON_MATERIALS_PATH,
  globalName: 'StudyVerseBabylonMaterialsModule',
  moduleId: '__builtin:@babylonjs/materials',
  label: 'Babylon.js Materials',
  maxBytes: 3 * 1024 * 1024,
  peerGlobals: [{ globalName: 'StudyVerseBabylonModule', moduleId: '__builtin:@babylonjs/core' }],
});

const pixiCapability = createLocalEngineCapability({
  version: LOCAL_PIXI_VERSION,
  path: LOCAL_PIXI_PATH,
  globalName: 'StudyVersePixiModule',
  moduleId: '__builtin:pixi.js',
  label: 'PixiJS',
  maxBytes: 2 * 1024 * 1024,
});

const matterCapability = createLocalEngineCapability({
  version: LOCAL_MATTER_VERSION,
  path: LOCAL_MATTER_PATH,
  globalName: 'StudyVerseMatterModule',
  moduleId: '__builtin:matter-js',
  label: 'Matter.js',
  maxBytes: 512 * 1024,
});

const howlerCapability = createLocalEngineCapability({
  version: LOCAL_HOWLER_VERSION,
  path: LOCAL_HOWLER_PATH,
  globalName: 'StudyVerseHowlerModule',
  moduleId: '__builtin:howler',
  label: 'Howler.js',
  maxBytes: 256 * 1024,
});

const rapier2dCapability = createLocalEngineCapability({
  version: LOCAL_RAPIER2D_VERSION,
  path: LOCAL_RAPIER2D_PATH,
  globalName: 'StudyVerseRapier2DModule',
  moduleId: '__builtin:@dimforge/rapier2d-compat',
  label: 'Rapier 2D (WASM)',
  maxBytes: 6 * 1024 * 1024,
});

const rapier3dCapability = createLocalEngineCapability({
  version: LOCAL_RAPIER3D_VERSION,
  path: LOCAL_RAPIER3D_PATH,
  globalName: 'StudyVerseRapier3DModule',
  moduleId: '__builtin:@dimforge/rapier3d-compat',
  label: 'Rapier 3D (WASM)',
  maxBytes: 7 * 1024 * 1024,
});

export type PackageBundleId =
  | 'three'
  | 'three/addons'
  | 'three/webgpu'
  | 'playcanvas'
  | '@studyverse/decoders'
  | '@babylonjs/core'
  | '@babylonjs/loaders'
  | '@babylonjs/gui'
  | '@babylonjs/materials'
  | 'pixi.js'
  | 'matter-js'
  | 'howler'
  | '@dimforge/rapier2d-compat'
  | '@dimforge/rapier3d-compat';

function wrapCapability<V extends string>(cap: {
  load: () => Promise<LocalEngineBundle<V>>;
  factory: (bundle: LocalEngineBundle<V>) => string;
}): {
  load: () => Promise<LocalEngineBundle<string>>;
  factory: (bundle: LocalEngineBundle<string>) => string;
} {
  return {
    load: () => cap.load() as Promise<LocalEngineBundle<string>>,
    factory: (b) => cap.factory(b as LocalEngineBundle<V>),
  };
}

const CAPABILITY_BY_BUNDLE_ID: Record<
  PackageBundleId,
  {
    load: () => Promise<LocalEngineBundle<string>>;
    factory: (bundle: LocalEngineBundle<string>) => string;
  }
> = {
  three: {
    load: loadLocalThreeBundle as () => Promise<LocalEngineBundle<string>>,
    factory: (b) => localThreeModuleFactory(b as LocalThreeBundle),
  },
  'three/addons': wrapCapability(threeAddonsCapability),
  'three/webgpu': wrapCapability(threeWebGpuCapability),
  playcanvas: wrapCapability(playCanvasCapability),
  '@studyverse/decoders': wrapCapability(decoderCapability),
  '@babylonjs/core': {
    load: loadLocalBabylonBundle as () => Promise<LocalEngineBundle<string>>,
    factory: (b) => localBabylonModuleFactory(b as LocalBabylonBundle),
  },
  '@babylonjs/loaders': wrapCapability(babylonLoadersCapability),
  '@babylonjs/gui': wrapCapability(babylonGuiCapability),
  '@babylonjs/materials': wrapCapability(babylonMaterialsCapability),
  'pixi.js': wrapCapability(pixiCapability),
  'matter-js': wrapCapability(matterCapability),
  howler: wrapCapability(howlerCapability),
  '@dimforge/rapier2d-compat': wrapCapability(rapier2dCapability),
  '@dimforge/rapier3d-compat': wrapCapability(rapier3dCapability),
};

export const BUNDLE_PATHS_BY_ID: Readonly<Record<PackageBundleId, string>> = Object.freeze({
  three: LOCAL_THREE_PATH,
  'three/addons': LOCAL_THREE_ADDONS_PATH,
  'three/webgpu': LOCAL_THREE_WEBGPU_PATH,
  playcanvas: LOCAL_PLAYCANVAS_PATH,
  '@studyverse/decoders': LOCAL_DECODER_PATH,
  '@babylonjs/core': LOCAL_BABYLON_PATH,
  '@babylonjs/loaders': LOCAL_BABYLON_LOADERS_PATH,
  '@babylonjs/gui': LOCAL_BABYLON_GUI_PATH,
  '@babylonjs/materials': LOCAL_BABYLON_MATERIALS_PATH,
  'pixi.js': LOCAL_PIXI_PATH,
  'matter-js': LOCAL_MATTER_PATH,
  howler: LOCAL_HOWLER_PATH,
  '@dimforge/rapier2d-compat': LOCAL_RAPIER2D_PATH,
  '@dimforge/rapier3d-compat': LOCAL_RAPIER3D_PATH,
});

export function isSupportedBundleId(id: string): id is PackageBundleId {
  return Object.hasOwn(CAPABILITY_BY_BUNDLE_ID, id);
}

export async function verifyRequiredPackageBundlesCached(
  bundleIds: readonly PackageBundleId[]
): Promise<{ supported: boolean; ok: boolean; missingIds: PackageBundleId[]; missingPaths: string[] }> {
  const uniqueIds = Array.from(new Set(bundleIds));
  if (uniqueIds.length === 0) {
    return { supported: false, ok: true, missingIds: [], missingPaths: [] };
  }
  const paths = uniqueIds.map((id) => BUNDLE_PATHS_BY_ID[id]);
  const res = await verifyOfflinePackageAssets(paths);
  if (!res.supported) {
    return { supported: false, ok: false, missingIds: [], missingPaths: [] };
  }
  const missingSet = new Set(res.missing);
  const missingIds = uniqueIds.filter((id) => missingSet.has(BUNDLE_PATHS_BY_ID[id]));
  return {
    supported: true,
    ok: res.ok && missingIds.length === 0,
    missingIds,
    missingPaths: res.missing,
  };
}

export async function loadPackageBundle(id: PackageBundleId): Promise<LocalEngineBundle<string>> {
  return CAPABILITY_BY_BUNDLE_ID[id].load();
}

export async function loadRequiredPackageBundles(
  bundleIds: readonly PackageBundleId[]
): Promise<ReadonlyMap<PackageBundleId, LocalEngineBundle<string>>> {
  const unique = Array.from(new Set(bundleIds));
  const entries = await Promise.all(
    unique.map(async (id) => [id, await loadPackageBundle(id)] as const)
  );
  return new Map(entries);
}

const THREE_ADDON_EXPORTS: Readonly<Record<string, { symbol: string; isNamespace?: boolean }>> = {
  '__builtin:three/addons/controls/OrbitControls.js': { symbol: 'OrbitControls' },
  '__builtin:three/addons/controls/PointerLockControls.js': { symbol: 'PointerLockControls' },
  '__builtin:three/addons/controls/MapControls.js': { symbol: 'MapControls' },
  '__builtin:three/addons/controls/DragControls.js': { symbol: 'DragControls' },
  '__builtin:three/addons/controls/FlyControls.js': { symbol: 'FlyControls' },
  '__builtin:three/addons/loaders/GLTFLoader.js': { symbol: 'GLTFLoader' },
  '__builtin:three/addons/loaders/OBJLoader.js': { symbol: 'OBJLoader' },
  '__builtin:three/addons/loaders/STLLoader.js': { symbol: 'STLLoader' },
  '__builtin:three/addons/loaders/HDRLoader.js': { symbol: 'HDRLoader' },
  '__builtin:three/addons/loaders/RGBELoader.js': { symbol: 'RGBELoader' },
  '__builtin:three/addons/loaders/SVGLoader.js': { symbol: 'SVGLoader' },
  '__builtin:three/addons/loaders/FontLoader.js': { symbol: 'FontLoader' },
  '__builtin:three/addons/loaders/DDSLoader.js': { symbol: 'DDSLoader' },
  '__builtin:three/addons/loaders/MTLLoader.js': { symbol: 'MTLLoader' },
  '__builtin:three/addons/environments/RoomEnvironment.js': { symbol: 'RoomEnvironment' },
  '__builtin:three/addons/geometries/TextGeometry.js': { symbol: 'TextGeometry' },
  '__builtin:three/addons/utils/SkeletonUtils.js': { symbol: 'SkeletonUtils', isNamespace: true },
  '__builtin:three/addons/utils/BufferGeometryUtils.js': {
    symbol: 'BufferGeometryUtils',
    isNamespace: true,
  },
  '__builtin:three/addons/postprocessing/EffectComposer.js': { symbol: 'EffectComposer' },
  '__builtin:three/addons/postprocessing/RenderPass.js': { symbol: 'RenderPass' },
  '__builtin:three/addons/postprocessing/UnrealBloomPass.js': { symbol: 'UnrealBloomPass' },
  '__builtin:three/addons/postprocessing/OutputPass.js': { symbol: 'OutputPass' },
  '__builtin:three/addons/postprocessing/ShaderPass.js': { symbol: 'ShaderPass' },
};

const BABYLON_SUBPATH_PARENTS: Readonly<Record<string, string>> = {
  '__builtin:@babylonjs/loaders/glTF': '__builtin:@babylonjs/loaders',
  '__builtin:@babylonjs/loaders/glTF/index.js': '__builtin:@babylonjs/loaders',
  '__builtin:@babylonjs/loaders/STL': '__builtin:@babylonjs/loaders',
  '__builtin:@babylonjs/loaders/STL/index.js': '__builtin:@babylonjs/loaders',
  '__builtin:@babylonjs/loaders/OBJ': '__builtin:@babylonjs/loaders',
  '__builtin:@babylonjs/loaders/OBJ/index.js': '__builtin:@babylonjs/loaders',
  '__builtin:@babylonjs/gui/2D': '__builtin:@babylonjs/gui',
  '__builtin:@babylonjs/gui/2D/index.js': '__builtin:@babylonjs/gui',
  '__builtin:@babylonjs/gui/3D': '__builtin:@babylonjs/gui',
  '__builtin:@babylonjs/gui/3D/index.js': '__builtin:@babylonjs/gui',
  '__builtin:@babylonjs/materials/grid': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/grid/index.js': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/water': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/water/index.js': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/sky': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/sky/index.js': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/cell': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/cell/index.js': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/gradient': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/gradient/index.js': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/terrain': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/terrain/index.js': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/simple': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/simple/index.js': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/normal': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/normal/index.js': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/shadowOnly': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/shadowOnly/index.js': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/mix': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/mix/index.js': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/fire': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/fire/index.js': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/lava': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/lava/index.js': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/fur': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/fur/index.js': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/triPlanar': '__builtin:@babylonjs/materials',
  '__builtin:@babylonjs/materials/triPlanar/index.js': '__builtin:@babylonjs/materials',
};

const EMIT_ORDER: readonly PackageBundleId[] = [
  'three',
  'three/webgpu',
  'three/addons',
  'playcanvas',
  '@studyverse/decoders',
  '@babylonjs/core',
  '@babylonjs/loaders',
  '@babylonjs/gui',
  '@babylonjs/materials',
  'pixi.js',
  'matter-js',
  'howler',
  '@dimforge/rapier2d-compat',
  '@dimforge/rapier3d-compat',
];

export function emitPackageModuleFactories(
  bundles: ReadonlyMap<PackageBundleId, LocalEngineBundle<string>>,
  requestedBuiltinIds: ReadonlySet<string>
): string[] {
  const out: string[] = [];

  for (const id of EMIT_ORDER) {
    const bundle = bundles.get(id);
    if (!bundle) continue;
    // Keep one copy of Three.Core for WebGPU, WebGL fallback and all addons.
    // The combined factory below verifies the WebGPU bundle independently.
    if (id === 'three' && bundles.has('three/webgpu')) {
      out.push('"__builtin:three":function(module,exports,__require){module.exports=__require("__builtin:three/webgpu");}');
      continue;
    }
    out.push(CAPABILITY_BY_BUNDLE_ID[id].factory(bundle));
  }

  for (const builtinId of requestedBuiltinIds) {
    const threeAddon = THREE_ADDON_EXPORTS[builtinId];
    if (threeAddon && bundles.has('three/addons')) {
      if (threeAddon.isNamespace) {
        out.push(
          `${JSON.stringify(builtinId)}:function(module,exports,__require){var a=__require("__builtin:three/addons");module.exports=a[${JSON.stringify(threeAddon.symbol)}];}`
        );
      } else {
        out.push(
          `${JSON.stringify(builtinId)}:function(module,exports,__require){var a=__require("__builtin:three/addons");module.exports=Object.freeze({__esModule:true,${threeAddon.symbol}:a[${JSON.stringify(threeAddon.symbol)}]});}`
        );
      }
      continue;
    }

    const babylonParent = BABYLON_SUBPATH_PARENTS[builtinId];
    if (babylonParent) {
      out.push(
        `${JSON.stringify(builtinId)}:function(module,exports,__require){module.exports=__require(${JSON.stringify(babylonParent)});}`
      );
    }
  }

  return out;
}
