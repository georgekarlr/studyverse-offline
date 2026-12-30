// The engine linker and guest SDK must agree about native dependencies.
// A namespace import can use any export. Named imports include aliases and
// re-exports resolved across the project's complete module graph.
export function playCanvasFeatures(sdk?:readonly string[], engine?:readonly string[], assets?:readonly string[]) {
  const uses=(name:string)=>!sdk || sdk.includes(name);
  const has=(name:string)=>!engine || engine.includes(name);
  const effects=uses('registerGraphicsEffects');
  const camera=effects && has('CameraFrame');
  const shadows=effects && has('LightComponentSystem');
  const particles=uses('registerGameplayMotion') && has('ParticleSystemComponentSystem');
  const lod=uses('registerPlayCanvasApp') && (!assets || assets.includes('createLod'));
  return {camera,shadows,particles,lod,hierarchy:shadows || particles || lod};
}

export type PlayCanvasFeatures=ReturnType<typeof playCanvasFeatures>;
