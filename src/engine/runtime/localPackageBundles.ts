import { createLocalEngineCapability, PLAYCANVAS_BUILTIN_ID, type LocalEngineBundle } from './localEngineBundle';
import { verifyOfflinePackageAssets } from '../../pwa/pwaRegistration';

import type { AssetDescriptorEntry } from './assets/scopedAssetBroker';
import { linkPlayCanvas, preparePlayCanvas } from './linkPlayCanvas';
import type { ResolvedModuleGraph } from './universal/moduleGraphResolver';
import { BASIS_PATH, BASIS_VERSION, AMMO_PATH, AMMO_VERSION, LOCAL_PLAYCANVAS_PATH, LOCAL_PLAYCANVAS_VERSION } from './playCanvasPackage.js';
export { LOCAL_PLAYCANVAS_PATH, LOCAL_PLAYCANVAS_VERSION };

const playCanvasConfig = {
  version: LOCAL_PLAYCANVAS_VERSION,
  path: LOCAL_PLAYCANVAS_PATH,
  globalName: 'StudyVersePlayCanvasModule',
  moduleId: PLAYCANVAS_BUILTIN_ID,
  label: 'PlayCanvas',
  prepare: preparePlayCanvas,
  maxBytes: 4 * 1024 * 1024,
};
const playCanvasCapability = createLocalEngineCapability(playCanvasConfig);
const physicsCapability = createLocalEngineCapability({
  version: AMMO_VERSION, path: AMMO_PATH, globalName: 'StudyVerseAmmo',
  moduleId: 'ammo', label: 'Rigid-body physics', maxBytes: 3*1024*1024,
});

const basisCapability = createLocalEngineCapability({
  version: BASIS_VERSION, path: BASIS_PATH, globalName: 'StudyVerseBasis',
  moduleId:'__builtin:basis', label: 'KTX2 textures', maxBytes: 2*1024*1024,
});

export type PackageBundleId = 'playcanvas' | 'ammo' | 'basis';
export const BUNDLE_PATHS_BY_ID: Readonly<Record<PackageBundleId, string>> = Object.freeze({
  playcanvas: LOCAL_PLAYCANVAS_PATH, ammo: AMMO_PATH, basis: BASIS_PATH,
});

export function isSupportedBundleId(id: string): id is PackageBundleId {
  return Object.hasOwn(BUNDLE_PATHS_BY_ID,id);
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
  if (id==='basis') return basisCapability.load();
  return id==='ammo' ? physicsCapability.load() : playCanvasCapability.load();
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

export function emitPlayCanvasModuleFactory(
  bundles: ReadonlyMap<PackageBundleId, LocalEngineBundle<string>>, graph: ResolvedModuleGraph, managed: boolean, manifest?:readonly AssetDescriptorEntry[],
): string | undefined {
  const bundle = bundles.get('playcanvas');
  if (!bundle || !graph.requiredBundleIds.includes('playcanvas')) return;
  const physics=graph.requiredBundleIds.includes('ammo') ? bundles.get('ammo') : undefined;
  const backend=physics ? physicsCapability.scriptFor(physics)+'\nconst Ammo=StudyVerseAmmo.default;' : '';
  return playCanvasCapability.factory(bundle, managed, () => linkPlayCanvas(bundle, graph, backend,manifest));
}

export function emitBasisFactory(bundles: ReadonlyMap<PackageBundleId, LocalEngineBundle<string>>) {
  const dependency=bundles.get('basis');
  if (!dependency) throw Error('Prepare the optional KTX2 texture package.');
  return basisCapability.factory(dependency);
}
