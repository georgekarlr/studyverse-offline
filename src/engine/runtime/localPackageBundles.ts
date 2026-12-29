import { createLocalEngineCapability, PLAYCANVAS_BUILTIN_ID, type LocalEngineBundle } from './localEngineBundle';
import { verifyOfflinePackageAssets } from '../../pwa/pwaRegistration';

import { LOCAL_PLAYCANVAS_PATH, LOCAL_PLAYCANVAS_VERSION } from './playCanvasPackage.js';
export { LOCAL_PLAYCANVAS_PATH, LOCAL_PLAYCANVAS_VERSION };

const playCanvasCapability = createLocalEngineCapability({
  version: LOCAL_PLAYCANVAS_VERSION,
  path: LOCAL_PLAYCANVAS_PATH,
  globalName: 'StudyVersePlayCanvasModule',
  moduleId: PLAYCANVAS_BUILTIN_ID,
  label: 'PlayCanvas',
  maxBytes: 4 * 1024 * 1024,
});

export type PackageBundleId = 'playcanvas';
export const BUNDLE_PATHS_BY_ID: Readonly<Record<PackageBundleId, string>> = Object.freeze({
  playcanvas: LOCAL_PLAYCANVAS_PATH,
});

export function isSupportedBundleId(id: string): id is PackageBundleId {
  return id === 'playcanvas';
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
  return playCanvasCapability.load();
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
  bundles: ReadonlyMap<PackageBundleId, LocalEngineBundle<string>>,
): string | undefined {
  const bundle = bundles.get('playcanvas');
  return bundle && playCanvasCapability.factory(bundle);
}
