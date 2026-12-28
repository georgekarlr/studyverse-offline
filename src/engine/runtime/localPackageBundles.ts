import { createLocalEngineCapability, type LocalEngineBundle } from './localEngineBundle';
import { verifyOfflinePackageAssets } from '../../pwa/pwaRegistration';

import { LOCAL_PLAYCANVAS_PATH, LOCAL_PLAYCANVAS_VERSION } from './playCanvasPackage.js';
export { LOCAL_PLAYCANVAS_PATH, LOCAL_PLAYCANVAS_VERSION };

export const LOCAL_DECODER_VERSION = '1.0.0';
export const LOCAL_DECODER_PATH = '/assets/studyverse-decoders-1.0.0.js';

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

const playCanvasCapability = createLocalEngineCapability({
  version: LOCAL_PLAYCANVAS_VERSION,
  path: LOCAL_PLAYCANVAS_PATH,
  globalName: 'StudyVersePlayCanvasModule',
  moduleId: '__builtin:playcanvas',
  label: 'PlayCanvas',
  maxBytes: 4 * 1024 * 1024,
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
  | 'playcanvas'
  | '@studyverse/decoders'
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
  playcanvas: wrapCapability(playCanvasCapability),
  '@studyverse/decoders': wrapCapability(decoderCapability),
  'matter-js': wrapCapability(matterCapability),
  howler: wrapCapability(howlerCapability),
  '@dimforge/rapier2d-compat': wrapCapability(rapier2dCapability),
  '@dimforge/rapier3d-compat': wrapCapability(rapier3dCapability),
};

export const BUNDLE_PATHS_BY_ID: Readonly<Record<PackageBundleId, string>> = Object.freeze({
  playcanvas: LOCAL_PLAYCANVAS_PATH,
  '@studyverse/decoders': LOCAL_DECODER_PATH,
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
  if (!isSupportedBundleId(id)) throw Error('Unsupported offline package. Check your project imports.');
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

const EMIT_ORDER: readonly PackageBundleId[] = [
  'playcanvas',
  '@studyverse/decoders',
  'matter-js',
  'howler',
  '@dimforge/rapier2d-compat',
  '@dimforge/rapier3d-compat',
];

export function emitPackageModuleFactories(
  bundles: ReadonlyMap<PackageBundleId, LocalEngineBundle<string>>,
): string[] {
  const out: string[] = [];

  for (const id of EMIT_ORDER) {
    const bundle = bundles.get(id);
    if (!bundle) continue;
    out.push(CAPABILITY_BY_BUNDLE_ID[id].factory(bundle));
  }

  return out;
}
