import createDecoder from 'draco3dgltf/draco_decoder_gltf_nodejs.js';
import decoderUrl from 'draco3dgltf/draco_decoder_gltf.wasm?url';
import { expandDraco } from './expandDraco';

self.onmessage=async ({data})=>{
  try {
    const response=await fetch(decoderUrl);
    if (!response.ok) throw Error('Unavailable model decoder.');
    const codec=await createDecoder({wasmBinary:await response.arrayBuffer()});
    const result=expandDraco(data,codec);
    self.postMessage(result,{transfer:[result.buffer]});
  } catch {
    self.postMessage(null);
  }
};
