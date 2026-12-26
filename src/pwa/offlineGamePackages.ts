import { BUNDLE_PATHS_BY_ID } from '../engine/runtime/localPackageBundles';
import { verifyOfflinePackageAssets } from './pwaRegistration';

export const offlinePackages = [
  { id: 'playcanvas', label: 'PlayCanvas' },
  { id: 'three/webgpu', label: 'Three.js WebGPU' },
  { id: '@studyverse/decoders', label: 'Texture and geometry decoders' },
] as const;
export type PackageId = typeof offlinePackages[number]['id'];
export const packagePaths = offlinePackages.map(({ id }) => BUNDLE_PATHS_BY_ID[id]);
export const packageStatusChanged = 'sv-offline-packages-changed';

// Only remember which optional extras were previously verified on this device.
// The current worker, never a stored preference, determines offline availability.
export async function checkOfflinePackages(prepare?: PackageId) {
  const path = prepare && BUNDLE_PATHS_BY_ID[prepare];
  const result = await verifyOfflinePackageAssets(packagePaths, path);
  const verified = result.supported && !result.unavailable &&
    packagePaths.every(p => result.cached.includes(p) !== result.missing.includes(p));
  const restore: PackageId[] = [];
  if (verified) {
    for (const {id} of offlinePackages) {
      const key = 'sv:offline-package:prepared:' + id;
      try {
        if (result.cached.includes(BUNDLE_PATHS_BY_ID[id])) {
          if (localStorage.getItem(key) !== '1') localStorage.setItem(key, '1');
        } else if (localStorage.getItem(key) === '1') restore.push(id);
      } catch { /* Package verification also works with storage disabled. */ }
    }
  }
  return { verified, cached: result.cached, restore };
}
