// Build the same minimal WebGL 2 engine surface already verified in CI.
// This is host build tooling, never imported into the guest or app shell.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { build } from 'esbuild';

export const THREE_ASSET_PATH='assets/studyverse-three-0.183.2.js';
const require=createRequire(import.meta.url);
export async function buildLocalThreeBundle(){
  const entry=require.resolve('three');
  const packageDir=resolve(dirname(entry),'..');
  const metadata=JSON.parse(readFileSync(resolve(packageDir,'package.json'),'utf8'));
  if(metadata.version!=='0.183.2'||metadata.license!=='MIT')throw Error('Unexpected Three.js package.');
  const license=readFileSync(resolve(packageDir,'LICENSE'),'utf8');
  if(license.includes('*/'))throw Error('Unexpected Three.js license delimiter.');
  const result=await build({
    stdin:{contents:"export { REVISION, WebGLRenderer, Scene, PerspectiveCamera, PlaneGeometry, MeshBasicMaterial, Mesh, TextureLoader, SRGBColorSpace, NearestFilter } from 'three';",resolveDir:packageDir,loader:'js'},
    bundle:true,platform:'browser',format:'iife',globalName:'StudyVerseThreeModule',
    target:'es2022',minify:true,write:false,legalComments:'inline',
    supported:{'inline-script':false},banner:{js:'/*\n'+license+'\n*/'},
  });
  const code=result.outputFiles[0].text;
  const bytes=Buffer.byteLength(code,'utf8');
  if(!bytes||bytes>1536*1024||/<\/script/i.test(code)||/<!--STUDYVERSE_/.test(code))throw Error('Unsafe or oversized Three.js bundle.');
  return code;
}
