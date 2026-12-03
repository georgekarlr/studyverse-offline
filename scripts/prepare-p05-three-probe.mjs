// Developer-only, never a production build input. Pin the isolated package
// and use the project's already locked esbuild to emit one inline-safe script.
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { build } from 'esbuild';

const dir=fileURLToPath(new URL('../tests/browser/three-probe/',import.meta.url));
const out=path.join(dir,'engine.txt');
rmSync(out,{force:true});
execFileSync('npm',['ci','--ignore-scripts','--no-audit','--no-fund','--fetch-retries=1','--fetch-timeout=30000'],{cwd:dir,stdio:'inherit',timeout:90000});
const packageDir=path.join(dir,'node_modules','three');
const metadata=JSON.parse(readFileSync(path.join(packageDir,'package.json'),'utf8'));
if(metadata.version!=='0.183.2'||metadata.license!=='MIT')throw Error('Unexpected Three.js package.');
const license=readFileSync(path.join(packageDir,'LICENSE'),'utf8');
if(license.includes('*/'))throw Error('Unexpected license comment delimiter.');
const result=await build({
  stdin:{contents:"export { REVISION, WebGLRenderer, Scene, PerspectiveCamera, PlaneGeometry, MeshBasicMaterial, Mesh, TextureLoader, SRGBColorSpace, NearestFilter } from 'three';",resolveDir:dir,loader:'js'},
  bundle:true,platform:'browser',format:'iife',globalName:'StudyVerseThreeProbe',
  target:'es2022',minify:true,write:false,legalComments:'inline',
  supported:{'inline-script':false},banner:{js:'/*\n'+license+'\n*/'},
});
const code=result.outputFiles[0].text;
const bytes=Buffer.byteLength(code,'utf8');
if(!bytes||bytes>1536*1024||/<\/script/i.test(code))throw Error('Unsafe or oversized Three.js probe bundle.');
writeFileSync(out,code);
console.log('Three.js isolated probe: '+metadata.version+', '+bytes+' inline bytes; production dependencies unchanged.');
