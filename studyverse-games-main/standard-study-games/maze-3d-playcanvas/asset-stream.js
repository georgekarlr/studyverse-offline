// The platform verifies revisions and streams large reads with bounded read-ahead.
export async function readAsset(api,path,meta,signal){
 const data=await api.readArrayBuffer(path,{signal,cache:false,readAhead:true});
 if(signal.aborted||meta&&data.byteLength!==meta.byteLength)throw Error('Incomplete offline data.');
 return data;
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
