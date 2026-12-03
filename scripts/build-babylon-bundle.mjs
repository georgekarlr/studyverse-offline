// Pinned, measured Babylon.js subset; build-time only.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const root=fileURLToPath(new URL('../',import.meta.url));
const dir=resolve(root,'node_modules/@babylonjs/core');
export const BABYLON_ASSET_PATH='assets/studyverse-babylon-9.32.0.js';
export async function buildLocalBabylonBundle(){
const metadata=JSON.parse(readFileSync(resolve(dir,'package.json'),'utf8'));
if(metadata.version!=='9.32.0'||metadata.license!=='Apache-2.0')throw Error('Unexpected Babylon.js package.');
const licenseNames=['LICENSE','LICENSE.md','LICENSE.txt','license.md','license.txt'];
const licensePath=licenseNames.map(n=>resolve(dir,n)).find(p=>existsSync(p));
if(!licensePath)throw Error('Babylon.js license missing.');
const noticeNames=['NOTICE','NOTICE.md','NOTICE.txt'];
const legal=[readFileSync(licensePath,'utf8'),...noticeNames.map(n=>resolve(dir,n)).filter(p=>existsSync(p)).map(p=>readFileSync(p,'utf8'))].join('\n');
if(legal.includes('*/'))throw Error('Unexpected license comment delimiter.');
const imports=[
  "export { Engine } from '@babylonjs/core/Engines/engine.js';",
  "export { Scene } from '@babylonjs/core/scene.js';",
  "export { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';",
  "export { Vector3 } from '@babylonjs/core/Maths/math.vector.js';",
  "export { Color3 } from '@babylonjs/core/Maths/math.color.js';",
  "export { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';",
  "export { Texture } from '@babylonjs/core/Materials/Textures/texture.js';",
  "export { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder.js';",
  "import '@babylonjs/core/Shaders/default.vertex.js';",
  "import '@babylonjs/core/Shaders/default.fragment.js';",
].join('\n');
const result=await build({stdin:{contents:imports,resolveDir:root,loader:'js'},bundle:true,platform:'browser',format:'iife',globalName:'StudyVerseBabylonModule',target:'es2022',minify:true,write:false,legalComments:'inline',supported:{'inline-script':false},banner:{js:'/*\n'+legal+'\n*/'},metafile:true});
const code=result.outputFiles[0].text,bytes=Buffer.byteLength(code,'utf8');
console.log('Local Babylon.js '+metadata.version+': '+bytes+' inline bytes; '+Object.keys(result.metafile.inputs).length+' bundle inputs.');
if(!bytes||bytes>1536*1024||/<\/script/i.test(code)||/<!--STUDYVERSE_/.test(code))throw Error('Unsafe or oversized Babylon.js candidate; do not raise the production budget implicitly.');
return code;
}
