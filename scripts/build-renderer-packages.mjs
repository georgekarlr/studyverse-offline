// Build the public API once. The host links the transitive closure of
// named imports from metadata, without evaluating engine code.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rolldown } from 'rolldown';
import { build } from 'esbuild';
import {
  LOCAL_PLAYCANVAS_PATH, LOCAL_PLAYCANVAS_VERSION, ENGINE_INDEX, BASIS_PATH, BASIS_VERSION, AMMO_PATH, AMMO_VERSION,
} from '../src/engine/runtime/playCanvasPackage.js';

const root = fileURLToPath(new URL('../', import.meta.url));
export const PLAYCANVAS_ASSET_PATH = LOCAL_PLAYCANVAS_PATH.slice(1);
export const AMMO_ASSET_PATH = AMMO_PATH.slice(1);

function verify(name, version, license) {
  const pkg = JSON.parse(readFileSync(root+'node_modules/'+name+'/package.json','utf8'));
  if (pkg.name!==name || pkg.version!==version || pkg.license!==license)
    throw Error('Unexpected offline dependency: '+name);
}

function checked(script) {
  if (!script || Buffer.byteLength(script)>4*1024*1024 || /<\/script|<!--STUDYVERSE_/i.test(script))
    throw Error('Unsafe or oversized offline renderer.');
  return script;
}

export async function buildLocalPlayCanvasBundle() {
  verify('playcanvas', LOCAL_PLAYCANVAS_VERSION, 'MIT');
  const license=readFileSync(root+'node_modules/playcanvas/LICENSE','utf8');
  if (!license.trim() || license.includes('*/')) throw Error('Invalid PlayCanvas license.');
  const names=Object.keys(await import('playcanvas')).filter(n=>n!=='Application');
  const input=Object.fromEntries(names.map((name,i)=>['p'+i,'engine:'+name]));
  const bundle=await rolldown({
    cwd:root,input,plugins:[{
      name:'native-engine-exports',
      resolveId(id) { if(id.startsWith('engine:')) return id; },
      load(id) { if(id.startsWith('engine:')) return 'export { '+id.slice(7)+' } from "playcanvas";'; },
    }],
  });
  try {
    const {output}=await bundle.generate({
      format:'cjs',exports:'named',minify:true,entryFileNames:'[name].js',chunkFileNames:'s[hash].js',
    });
    const chunks=Object.create(null), entries=Object.create(null);
    const files=new Set(output.map(c=>c.fileName));
    for (const chunk of output) {
      if (chunk.type!=='chunk' || chunk.dynamicImports.length ||
          chunk.imports.some(dep=>!files.has(dep)) || !/^[\w-]+\.js$/.test(chunk.fileName))
        throw Error('Renderer contains an external dependency or unexpected file.');
      const key='./'+chunk.fileName;
      chunks[key]=[chunk.imports.map(n=>'./'+n),chunk.code];
      if (chunk.isEntry) entries[chunk.facadeModuleId.slice(7)]=key;
    }
    if (names.some(n=>!entries[n])) throw Error('Incomplete PlayCanvas export index.');
    return checked('/*\n'+license+'\n*/\n'+ENGINE_INDEX+JSON.stringify({entries,chunks}));
  } finally { await bundle.close(); }
}

export async function buildAmmoBundle() {
  verify('sync-ammo', AMMO_VERSION, 'ISC');
  const result=await build({
    stdin:{contents:'import Ammo from "sync-ammo/dist/ammo.module.js"; export default Ammo;',resolveDir:root},
    bundle:true,platform:'browser',format:'iife',globalName:'StudyVerseAmmo',target:'es2022',
    minify:true,write:false,supported:{'inline-script':false},legalComments:'inline',
    banner:{js:'/* sync-ammo '+AMMO_VERSION+' (ISC), based on ammo.js and Bullet (zlib) */'},
  });
  return checked(result.outputFiles[0].text);
}

export const BASIS_ASSET_PATH = BASIS_PATH.slice(1);
export async function buildBasisBundle() {
  verify('@h00w/basis-universal-transcoder', BASIS_VERSION, 'MIT');
  const bytes=readFileSync(root+'node_modules/@h00w/basis-universal-transcoder/dist/basis_capi_transcoder.wasm');
  const decoder=await build({
    entryPoints:[root+'src/engine/runtime/assets/basisDecoder.ts'],
    // The upstream Node path requires fs. The guest always uses embedded bytes.
    alias:{fs:'./scripts/browser-no-fs.mjs'},
    define:{'globalThis.process':'undefined',__BASIS_WASM__:JSON.stringify(bytes.toString('base64'))},
    bundle:true,platform:'browser',format:'iife',globalName:'Decoder',target:'es2022',
    minify:true,write:false,supported:{'inline-script':false},legalComments:'inline',
    banner:{js:'function makeBasisDecoder(){'},
    footer:{js:'return Decoder;}'},
  });
  // One sealed copy of the decoder serves the worker and workerless runtimes.
  const result=await build({
    entryPoints:[root+'src/engine/runtime/assets/basisTexture.ts'],
    bundle:true,platform:'browser',format:'iife',globalName:'StudyVerseBasis',target:'es2022',
    minify:true,write:false,supported:{'inline-script':false},legalComments:'inline',
    banner:{js:'/* @h00w/basis-universal-transcoder '+BASIS_VERSION+' (MIT), Basis Universal (Apache-2.0) */\n'+decoder.outputFiles[0].text},
  });
  return checked(result.outputFiles[0].text);
}
