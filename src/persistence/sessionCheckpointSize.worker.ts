// The worker receives a structured clone, never live controller references.
const scope=globalThis as unknown as {onmessage:((event:MessageEvent)=>void)|null;postMessage:(value:unknown)=>void};
scope.onmessage=event=>{
  const {id,state}=event.data;
  try{scope.postMessage({id,bytes:new TextEncoder().encode(JSON.stringify({state})).byteLength});}
  catch{scope.postMessage({id,bytes:null});}
};
export {};
