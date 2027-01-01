// The caller has checked the manifest against its per-resource limit.
// Stay inside the verified broker and never retry a partially read revision.
export async function readAsset(api,path,meta,signal){
 const length=meta?.byteLength,chunk=256*1024;
 if(!Number.isSafeInteger(length)||length<chunk||!api.readRange||!api.getStats?.().v2RangeSupported)
  return api.readArrayBuffer(path,{signal,cache:false});
 const output=length>chunk?new Uint8Array(length):null;
 for(let at=0;at<length;at+=chunk){
  if(signal.aborted)throw Error('Loading canceled.');
  const size=Math.min(chunk,length-at);
  const bytes=await api.readRange(path,at,size,{signal});
  if(signal.aborted||!(bytes instanceof Uint8Array)||bytes.byteLength!==size)throw Error('Incomplete offline data.');
  if(!output)return bytes.byteOffset===0&&bytes.buffer.byteLength===length?bytes.buffer:bytes.slice().buffer;
  output.set(bytes,at);
 }
 return output.buffer;
}

// Keep the input order even if the second lane returns first. On the first
// error cancel the sibling before any more work or UI updates are started.
export async function loadPairs(items,signal,load){
 const jobs=new AbortController(),abort=()=>jobs.abort();
 signal.addEventListener('abort',abort,{once:true});
 const output=new Array(items.length);
 let cursor=0;
 async function lane(){
  while(cursor<items.length){
   if(signal.aborted||jobs.signal.aborted)throw Error('Loading canceled.');
   const index=cursor++;
   output[index]=await load(items[index],jobs.signal,index);
  }
 }
 try{
  await Promise.all([lane(),lane()]);
  if(signal.aborted)throw Error('Loading canceled.');
  return output;
 }finally{signal.removeEventListener('abort',abort);abort();}
}
