import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

self.onmessage = async ({data:{buffer,options}}) => {
  try {
    const {count,stride,mode,filter}=options;
    if (!Number.isSafeInteger(count) || count<1 || count>2000000 || !Number.isInteger(stride) ||
        stride<1 || stride>256 || count*stride>16*1024*1024 ||
        !['ATTRIBUTES','TRIANGLES','INDICES'].includes(mode) ||
        !['NONE','OCTAHEDRAL','QUATERNION','EXPONENTIAL'].includes(filter) ||
        (mode==='ATTRIBUTES' ? stride%4!==0 : (![2,4].includes(stride) || filter!=='NONE')) ||
        (mode==='TRIANGLES' && (count%3 || count>600000)) ||
        (filter==='OCTAHEDRAL' && ![4,8].includes(stride)) || (filter==='QUATERNION' && stride!==8)) {
      throw Error('Invalid Meshopt buffer layout.');
    }
    await MeshoptDecoder.ready;
    const result = new Uint8Array(count*stride);
    MeshoptDecoder.decodeGltfBuffer(result,count,stride,new Uint8Array(buffer),mode,filter);
    self.postMessage({result},[result.buffer]);
  } catch (error) { self.postMessage({error:error?.message || 'Meshopt decode failed.'}); }
};
