// These projects must remain independently importable. Run this after editing
// common source modules. No generated code reaches outside its game folder.
import {copyFile} from 'node:fs/promises';
const root=new URL('../../',import.meta.url);
const standard=['car-parking','cargo-crane','maze'].map(name=>'standard-study-games/'+name+'-3d-wasm/');
const crystal=['standard-study','study-session'].map(type=>type+'-games/crystal-arena-3d-wasm/src/rendering/');
const boss='study-session-games/boss-arena-3d-wasm/src/';
async function distribute(source,folders,names){
 for(const folder of folders)for(const name of names){
  await copyFile(new URL(source+name,root),new URL(folder+name,root));
 }
}
await distribute('tools/wasm-3d/',[...standard,...crystal,boss],['asset-stream.js']);
await distribute('tools/wasm-3d/',standard,['mesh-renderer.js']);
await distribute('study-session-games/crystal-boss-arena-3d-wasm/src/rendering/',crystal,
 ['arena-shaders.js','crystal-lighting.js','material-atlas.js','gpu-timer.js']);
await distribute('tools/wasm-3d/crystal/',crystal,[
 'scene-batches.js','webgpu-batches.js','webgpu-scene.js','pose-work.js','arena-backend.js'
]);
