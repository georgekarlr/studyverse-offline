// Only invoked by Vite. No WASM or worker code is imported by the host app.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {build} from 'esbuild';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=path=>readFileSync(path,'utf8');
export const DECODER_ASSET_PATH='assets/studyverse-decoders-1.0.0.js';
const config={bundle:true,platform:'browser',format:'iife',target:'es2022',write:false,minify:true,
  legalComments:'inline',supported:{'inline-script':false}};

function codec(name, version, license) {
  const dir=resolve(root,'node_modules',name);
  const meta=JSON.parse(read(resolve(dir,'package.json')));
  if (meta.name!==name || meta.version!==version || meta.license!==license) {
    throw Error('Unexpected offline codec package: '+name);
  }
  return dir;
}

function notices(basis,meshopt) {
  const license=[
    'Basis Universal (Binomial LLC) and Draco (The Draco Authors): Apache-2.0.',
    read(resolve(basis,'BASIS-LICENSE')),
    read(resolve(basis,'BASIS-NOTICE')),
    read(resolve(meshopt,'LICENSE.md')),
  ].join('\n');
  return '/*\n'+license.replaceAll('*/','* /')+'\n*/';
}

async function workerSource(kind,libs,wrapper,binary) {
  const define={};
  let banner='';
  if (binary) {
    const bytes=readFileSync(resolve(libs,binary));
    if (bytes.readUInt32LE(0)!==0x6d736100 || bytes.length>1100*1024) throw Error('Invalid local codec.');
    define.__WASM__=JSON.stringify(bytes.toString('base64'));
    // Keep Emscripten's original classic-worker scope and factory name intact.
    banner=read(resolve(libs,wrapper))+'\n;';
  }
  const output=await build({...config,entryPoints:[resolve(root,'scripts/decoders',kind+'.worker.js')],define,banner:{js:banner}});
  return output.outputFiles[0].text;
}

export async function buildLocalDecoderBundle() {
  const basis=resolve(codec('@loaders.gl/textures','4.5.5','MIT'),'dist/libs');
  const draco=codec('draco3d','1.5.9','Apache-2.0');
  const meshopt=codec('meshoptimizer','1.3.0','MIT');
  const sources={
    basis:await workerSource('basis',basis,'basis_transcoder.js','basis_transcoder.wasm'),
    draco:await workerSource('draco',draco,'draco_decoder_nodejs.js','draco_decoder.wasm'),
    meshopt:await workerSource('meshopt'),
  };
  const result=await build({...config,globalName:'StudyVerseDecoderModule',banner:{js:notices(basis,meshopt)},
    stdin:{resolveDir:resolve(root,'scripts/decoders'),contents:"export {createDecoders} from './client.js';"},
    plugins:[{name:'local-decoder-sources',setup(b){
      b.onResolve({filter:/^studyverse:decoder-sources$/},()=>({path:'sources',namespace:'codecs'}));
      b.onLoad({filter:/.*/,namespace:'codecs'},()=>({contents:'export const sources='+JSON.stringify(sources)+';'}));
    }}]});
  const code=result.outputFiles[0].text;
  if (!code || Buffer.byteLength(code)>2*1024*1024 || /<\/script/i.test(code) || /<!--STUDYVERSE_/.test(code)) throw Error('Unsafe or oversized decoder bundle.');
  return code;
}
