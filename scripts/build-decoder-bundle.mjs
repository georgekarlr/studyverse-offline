// Only invoked by Vite. No WASM or worker code is imported by the host app.
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {build} from 'esbuild';

const root=fileURLToPath(new URL('../',import.meta.url));
const three=resolve(root,'node_modules/three');
const libs=resolve(three,'examples/jsm/libs');
const read=path=>readFileSync(path,'utf8');
export const DECODER_ASSET_PATH='assets/studyverse-decoders-0.183.2.js';
const config={bundle:true,platform:'browser',format:'iife',target:'es2022',write:false,minify:true,
  legalComments:'inline',supported:{'inline-script':false}};

function notices() {
  // Use a local copy of the standard Apache terms shipped by an existing
  // dependency, not an HTTP request during a build or a game launch.
  const terms=['@babylonjs/core','typescript','@dimforge/rapier3d-compat'].flatMap(pkg=>
    ['LICENSE','LICENSE.md','LICENSE.txt','license.md','license.txt'].map(name=>resolve(root,'node_modules',pkg,name)))
    .filter(path=>existsSync(path)).map(read).find(text=>/Apache License/i.test(text) && /END OF TERMS AND CONDITIONS/i.test(text));
  if (!terms) throw Error('Missing local Apache License 2.0 text for the decoder bundle.');
  const license=[read(resolve(three,'LICENSE')),
    'Basis Universal (Binomial LLC) and Draco (The Draco Authors): Apache-2.0.',
    read(resolve(libs,'basis/README.md')),read(resolve(libs,'draco/README.md')),terms,
    'meshoptimizer — Copyright (c) 2016-2026 Arseny Kapoulkine. MIT License.',
    'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:',
    'The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.',
    'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.',
  ].join('\n');
  return '/*\n'+license.replaceAll('*/','* /')+'\n*/';
}

async function workerSource(kind,wrapper,binary) {
  const define={};
  let banner='';
  if (binary) {
    const bytes=readFileSync(resolve(libs,binary));
    if (bytes.readUInt32LE(0)!==0x6d736100 || bytes.length>1024*1024) throw Error('Invalid local codec.');
    define.__WASM__=JSON.stringify(bytes.toString('base64'));
    // Keep Emscripten's original classic-worker scope and factory name intact.
    banner=read(resolve(libs,wrapper))+'\n;';
  }
  const output=await build({...config,entryPoints:[resolve(root,'scripts/decoders',kind+'.worker.js')],define,banner:{js:banner}});
  return output.outputFiles[0].text;
}

export async function buildLocalDecoderBundle() {
  const meta=JSON.parse(read(resolve(three,'package.json')));
  if (meta.version!=='0.183.2' || meta.license!=='MIT') throw Error('Unexpected offline codec source package.');
  const sources={
    basis:await workerSource('basis','basis/basis_transcoder.js','basis/basis_transcoder.wasm'),
    draco:await workerSource('draco','draco/draco_wasm_wrapper.js','draco/draco_decoder.wasm'),
    meshopt:await workerSource('meshopt'),
  };
  const result=await build({...config,globalName:'StudyVerseDecoderModule',banner:{js:notices()},
    stdin:{resolveDir:resolve(root,'scripts/decoders'),contents:"export {createDecoders} from './client.js'; export {decodeThreeTexture,decodeThreeGeometry} from './three.js';"},
    plugins:[{name:'local-decoder-sources',setup(b){
      b.onResolve({filter:/^studyverse:decoder-sources$/},()=>({path:'sources',namespace:'codecs'}));
      b.onLoad({filter:/.*/,namespace:'codecs'},()=>({contents:'export const sources='+JSON.stringify(sources)+';'}));
    }}]});
  const code=result.outputFiles[0].text;
  if (!code || Buffer.byteLength(code)>2*1024*1024 || /<\/script/i.test(code) || /<!--STUDYVERSE_/.test(code)) throw Error('Unsafe or oversized decoder bundle.');
  return code;
}
