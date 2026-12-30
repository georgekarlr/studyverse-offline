import { usesDraco } from './dracoHeader';

export async function prepareModelImport(bytes: Uint8Array): Promise<Uint8Array> {
  if (!usesDraco(bytes)) return bytes;
  const worker=new Worker(new URL('./dracoImport.worker.ts',import.meta.url),{type:'module'});
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<Uint8Array>((resolve,reject)=>{
      const fail=()=>reject(Error('Cannot expand this Draco model. Export a self-contained triangle mesh.'));
      timeout=setTimeout(fail,60000);
      worker.onerror=worker.onmessageerror=fail;
      worker.onmessage=({data})=>data instanceof Uint8Array ? resolve(data) : fail();
      worker.postMessage(bytes,[bytes.buffer]);
    });
  } finally {
    clearTimeout(timeout);
    worker.terminate();
  }
}
