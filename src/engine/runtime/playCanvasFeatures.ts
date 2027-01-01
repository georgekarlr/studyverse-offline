// The engine linker and guest SDK must agree about native dependencies.
// The graph resolves aliases and named re-exports before selecting features.
export function playCanvasFeatures(sdk:readonly string[], engine:readonly string[], assets?:readonly string[]) {
  const uses=(name:string)=>sdk.includes(name);
  const has=(name:string)=>engine.includes(name);
  const effects=uses('registerGraphicsEffects');
  const camera=effects && has('CameraFrame');
  const shadows=effects && has('LightComponentSystem');
  const particles=uses('registerGameplayMotion') && has('ParticleSystemComponentSystem');
  const lod=uses('registerPlayCanvasApp') && (!assets || assets.includes('createLod'));
  return {effects,camera,shadows,particles,lod,hierarchy:shadows || particles || lod};
}

export type PlayCanvasFeatures=ReturnType<typeof playCanvasFeatures>;
