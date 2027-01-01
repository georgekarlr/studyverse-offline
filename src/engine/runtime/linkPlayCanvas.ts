import type { LocalEngineBundle } from './localEngineBundle';
import { isDdsAsset, isGlbAsset, isRasterAsset, isSoundAsset } from './assets/assetLayout';
import type { AssetDescriptorEntry } from './assets/scopedAssetBroker';
import { ENGINE_INDEX } from './playCanvasPackage.js';
import { playCanvasFeatures } from './playCanvasFeatures';
import type { ResolvedModuleGraph } from './universal/moduleGraphResolver';

interface EngineIndex {
  entries: Record<string, string>;
  chunks: Record<string, [string[], string]>;
}
const indices = new WeakMap<LocalEngineBundle<string>, EngineIndex>();
// Keep the parsed index for future projects and a detached license header.
// A substring can otherwise pin the entire source buffer on some engines.
export function preparePlayCanvas(bundle:{version:string;script:string}) {
  const start=bundle.script.indexOf(ENGINE_INDEX);
  if (start<0) throw Error('Rebuild the offline PlayCanvas package.');
  const index=JSON.parse(bundle.script.slice(start+ENGINE_INDEX.length)) as EngineIndex;
  if (!index?.entries || !index.chunks) throw Error('Incomplete PlayCanvas module graph.');
  indices.set(bundle,index);
  bundle.script=new TextDecoder().decode(new TextEncoder().encode(bundle.script.slice(0,start)));
}

// Retain only the last assembled engine for quick restarts. Never cache
// guest modules, live instances, host identifiers or generated game code.
const previous = new WeakMap<EngineIndex, {key:string; script:string}>();
const managed = [
  'AppBase', 'RESOLUTION_AUTO', 'RESOLUTION_FIXED',
];
const services = {
  createWorldStreamer:['TextureUtils','PIXELFORMAT_RGBA8'],
  loadKtx2: [
    'Asset','Texture','FILTER_LINEAR','FILTER_LINEAR_MIPMAP_LINEAR','PIXELFORMAT_RGBA8',
    'PIXELFORMAT_DXT5','PIXELFORMAT_SRGBA8','PIXELFORMAT_DXT5_SRGBA','PIXELFORMAT_ASTC_4x4','PIXELFORMAT_ASTC_4x4_SRGB',
    'PIXELFORMAT_ETC2_RGBA','PIXELFORMAT_ETC2_SRGBA',
  ],
};

function requiredExports(graph: ResolvedModuleGraph,manifest?:readonly AssetDescriptorEntry[]) {
  const names = new Set(graph.playCanvasImports);
  const uses = (name: string) => graph.sdkImports.includes(name);
  if (uses('registerPlayCanvasApp')) {
    for (const name of managed) names.add(name);
    const features=playCanvasFeatures(graph.sdkImports,graph.playCanvasImports,graph.assetMethods);
    if (features.lod) {
      names.add('Entity');
      names.add('MeshInstance');
    }
    if (features.camera) {
      names.add('GAMMA_SRGB');
      names.add('TONEMAP_LINEAR');
    }
    if (features.shadows) {
      names.add('SHADOWUPDATE_NONE');
      names.add('SHADOWUPDATE_THISFRAME');
      names.add('SHADOWUPDATE_REALTIME');
    }
    if (features.hierarchy) {
      names.add('Component');
      names.add('ComponentSystem');
    }
    if (manifest?.length) {
      const asset=(method:string)=>!graph.assetMethods || graph.assetMethods.includes(method);
      const models=asset('loadModel') && manifest.some(isGlbAsset);
      if (models) names.add('ContainerHandler');
      const dds=asset('loadTexture') && manifest.some(isDdsAsset);
      const raster=asset('loadTexture') && manifest.some(isRasterAsset);
      if (models || raster || dds || (asset('loadSound') && manifest.some(isSoundAsset))) names.add('Asset');
      // Native image and container handlers bring their own dependencies.
      // Only the DDS mip reader constructs compressed textures directly.
      if (dds) {
        for (const name of ['Texture','TextureUtils','PIXELFORMAT_DXT1','PIXELFORMAT_DXT3',
          'PIXELFORMAT_DXT5','FILTER_LINEAR','FILTER_LINEAR_MIPMAP_LINEAR']) names.add(name);
      }
    }
    for (const [service, exports] of Object.entries(services)) {
      if (service==='loadKtx2' && !graph.requiredBundleIds.includes('basis')) continue;
      if (uses(service)) for (const name of exports) names.add(name);
    }
  }
  return [...names];
}

// The source comes exclusively from a verified local engine capability.
// Resolve the graph here, never inside a frame callback or a game's source.
// Only the sandbox executes these factories. No host eval or remote imports.
export function linkPlayCanvas(bundle: LocalEngineBundle<string>, graph: ResolvedModuleGraph, physics: string,manifest?:readonly AssetDescriptorEntry[]) {
  const index=indices.get(bundle);
  if (!index) throw Error('Prepare the offline PlayCanvas package.');
  const {entries,chunks}=index;
  // Canonicalize only native roots. Project module evaluation order and
  // dependency order within a PlayCanvas chunk remain unchanged.
  const roots=requiredExports(graph,manifest).map(name=>{
    if (!Object.hasOwn(entries,name)) throw Error(`Unknown PlayCanvas export "${name}".`);
    return entries[name];
  }).sort();
  const signature=JSON.stringify([!!physics,roots]);
  const last=previous.get(index);
  if (last?.key===signature) return last.script;
  const selected=new Set<string>();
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
  const script=bundle.script + `var StudyVersePlayCanvasModule=(()=>{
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
