import type { PackageBundleId } from './localPackageBundles';

export const RENDERER_BUNDLES = {
  playcanvas: ['playcanvas'],
} as const satisfies Record<string, readonly PackageBundleId[]>;

export type LocalEngineSelection = keyof typeof RENDERER_BUNDLES;

export const LOCAL_ENGINE_LABELS = {
  playcanvas: 'PlayCanvas',
} as const satisfies Record<LocalEngineSelection, string>;

export function projectRenderer(ids: readonly PackageBundleId[]): LocalEngineSelection | undefined {
  return ids.includes('playcanvas') ? 'playcanvas' : undefined;
}
