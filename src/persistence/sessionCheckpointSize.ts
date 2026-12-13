// Exact logical JSON metadata bounds, shared by recovery worker and fallback.
export function measureCheckpointStateSync(state:unknown):number {
  return new TextEncoder().encode(JSON.stringify({state})).byteLength;
}
export function checkpointBytesWithStateSize(header:object,stateBytes:number):number {
  // Join the two JSON objects exactly, including the separator only when
  // both contain fields. This also handles a state omitted by JSON.stringify.
  const {state:_state,...metadata}=header as Record<string,unknown>;
  const headerBytes=new TextEncoder().encode(JSON.stringify(metadata)).byteLength;
  return headerBytes+(stateBytes>2?stateBytes-2+(headerBytes>2?1:0):0);
}
