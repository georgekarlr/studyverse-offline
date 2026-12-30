import type { LocalEngineBundle } from './localEngineBundle';
import { ENGINE_INDEX } from './playCanvasPackage.js';
import type { ResolvedModuleGraph } from './universal/moduleGraphResolver';

interface EngineIndex {
  entries: Record<string, string>;
  chunks: Record<string, [string[], string]>;
}
const indices = new WeakMap<LocalEngineBundle<string>, EngineIndex>();
// Retain only the last assembled engine for quick restarts. Never cache
// guest modules, live instances, host identifiers or generated game code.
const previous = new WeakMap<EngineIndex, {key:string; script:string}>();
const managed = [
  'AppBase', 'RESOLUTION_AUTO', 'RESOLUTION_FIXED', 'LAYERID_UI', 'Asset', 'Entity', 'MeshInstance',
  'Texture', 'TextureUtils', 'PIXELFORMAT_RGBA8', 'PIXELFORMAT_DXT1', 'PIXELFORMAT_DXT3',
  'PIXELFORMAT_DXT5', 'FILTER_LINEAR', 'FILTER_LINEAR_MIPMAP_LINEAR',
];
// Only the convenience factory takes dynamic options. Native AppOptions
// projects declare systems and handlers through their own static imports.
const services = {
  createPlayCanvasApp: [
    'AppOptions','CameraComponentSystem','RenderComponentSystem','LightComponentSystem',
    'SpriteComponentSystem','AnimComponentSystem','ParticleSystemComponentSystem',
    'SoundComponentSystem','AudioListenerComponentSystem','BatchManager','SoundManager',
    'TextureHandler','JsonHandler','BinaryHandler','RenderHandler','MaterialHandler',
    'CubemapHandler','ContainerHandler','AnimationHandler','AnimClipHandler','AnimStateGraphHandler',
    'TextureAtlasHandler','SpriteHandler','AudioHandler',
  ],
  loadKtx2: ['PIXELFORMAT_SRGBA8','PIXELFORMAT_DXT5_SRGBA','PIXELFORMAT_ASTC_4x4','PIXELFORMAT_ASTC_4x4_SRGB',
    'PIXELFORMAT_ETC2_RGBA','PIXELFORMAT_ETC2_SRGBA'],
  registerGraphicsEffects: [
    'LightComponent','SHADOWUPDATE_NONE','SHADOWUPDATE_THISFRAME','SHADOWUPDATE_REALTIME','GAMMA_SRGB','TONEMAP_LINEAR',
  ],
  registerGameplayMotion: ['SpriteComponent','SoundSlot','SoundComponent'],
};

function requiredExports(graph: ResolvedModuleGraph, entries: EngineIndex['entries']) {
  if (!graph.playCanvasImports) return Object.keys(entries);
  const names = new Set(graph.playCanvasImports);
  const uses = (name: string) => !graph.sdkImports || graph.sdkImports.includes(name);
  if (uses('registerPlayCanvasApp') || uses('createPlayCanvasApp')) {
    for (const name of managed) names.add(name);
    for (const [service, exports] of Object.entries(services)) {
      if (uses(service)) for (const name of exports) names.add(name);
    }
  }
  return [...names];
}

// The source comes exclusively from a verified local engine capability.
// Resolve the graph here, never inside a frame callback or a game's source.
// Only the sandbox executes these factories. No host eval or remote imports.
export function linkPlayCanvas(bundle: LocalEngineBundle<string>, graph: ResolvedModuleGraph, physics: string) {
  const start = bundle.script.indexOf(ENGINE_INDEX);
  if (start<0) throw Error('Rebuild the offline PlayCanvas package.');
  let index=indices.get(bundle);
  if (!index) {
    index=JSON.parse(bundle.script.slice(start+ENGINE_INDEX.length)) as EngineIndex;
    indices.set(bundle,index);
  }
  const {entries,chunks}=index;
  const selected=new Set<string>();
  const roots=requiredExports(graph,entries).map(name=>{
    if (!Object.hasOwn(entries,name)) throw Error(`Unknown PlayCanvas export "${name}".`);
    return entries[name];
  });
  const signature=JSON.stringify([!!physics,roots]);
  const last=previous.get(index);
  if (last?.key===signature) return last.script;
  const pending=[...roots];
  while (pending.length) {
    const key=pending.pop()!;
    if (selected.has(key)) continue;
    if (!Object.hasOwn(chunks,key)) throw Error('Incomplete PlayCanvas module graph.');
    selected.add(key);
    pending.push(...chunks[key][0]);
  }
  const modules=Array.from(selected,key=>
    JSON.stringify(key)+':function(module,exports,require){\n'+chunks[key][1]+'\n}'
  );
  const script=bundle.script.slice(0,start) + `var StudyVersePlayCanvasModule=(()=>{
    'use strict';
    ${physics}
    const definitions={${modules.join(',\n')}}, loaded=Object.create(null), api=Object.create(null);
    function load(key) {
      if (loaded[key]) return loaded[key].exports;
      if (!Object.hasOwn(definitions,key)) throw Error('Unlinked engine dependency.');
      const mod=loaded[key]={exports:{}};
      definitions[key](mod,mod.exports,load);
      return mod.exports;
    }
    for (const key of ${JSON.stringify(roots)}) Object.assign(api,load(key));
    return api;
  })();`;
  previous.set(index,{key:signature,script});
  return script;
}
