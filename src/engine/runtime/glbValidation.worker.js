import { validateGlbSnapshot } from './sessionGlbCore.js';

self.onmessage = async ({data}) => {
  try {
    const summary = await validateGlbSnapshot(data.raw,data.profile,data.hasDecoder);
    self.postMessage({summary});
  } catch (error) {
    self.postMessage({error: error instanceof Error ? error.message : 'Invalid GLB model.'});
  }
};
self.postMessage({ready:true,bitmap:typeof createImageBitmap === 'function' && typeof Blob === 'function'});
