import type { PackageBundleId } from './localPackageBundles';

// A WebGPU project also depends on the Three.js core for WebGL fallback.
export const RENDERER_BUNDLES = {
  three: ['three'],
  'three/webgpu': ['three', 'three/webgpu'],
  babylon: ['@babylonjs/core'],
  playcanvas: ['playcanvas'],
} as const satisfies Record<string, readonly PackageBundleId[]>;

export type LocalEngineSelection = keyof typeof RENDERER_BUNDLES | 'mixed';

export const LOCAL_ENGINE_LABELS = {
  three: 'Three.js',
  'three/webgpu': 'Three.js WebGPU',
  babylon: 'Babylon.js',
  playcanvas: 'PlayCanvas',
  mixed: 'Mixed 3D engines',
} as const satisfies Record<LocalEngineSelection, string>;

export function projectRenderer(ids: readonly PackageBundleId[]): LocalEngineSelection | undefined {
  const webgpu = ids.includes('three/webgpu');
  const three = webgpu || ids.includes('three');
  const babylon = ids.includes('@babylonjs/core');
  const playcanvas = ids.includes('playcanvas');
  if (Number(three) + Number(babylon) + Number(playcanvas) > 1) return 'mixed';
  if (three) return webgpu ? 'three/webgpu' : 'three';
  if (babylon) return 'babylon';
  if (playcanvas) return 'playcanvas';
  return undefined;
}
