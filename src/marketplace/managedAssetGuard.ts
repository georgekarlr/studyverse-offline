import type {AssetByteSource} from '../engine/runtime/assets/scopedAssetBroker';
import {ManagedAssetFault} from '../engine/runtime/assets/managedAssetFault';
const MiB=1024*1024;
// Host delivery limits only, not a bound on guest JS/WASM CPU or memory.
// A refillable budget avoids imposing a fixed maximum play duration.
const BYTE_BURST=256*MiB,BYTES_PER_SECOND=32*MiB,REQUEST_BURST=1024,REQUESTS_PER_SECOND=128;
export function assertLaunchActive(signal?:AbortSignal):void{
 if(signal?.aborted)throw signal.reason??new DOMException('Aborted','AbortError');
}
/** One independent ledger per resolved managed launch; ordinary IDE and
 * publication validation sources are not wrapped. Charge attempted delivery
 * before allocating bytes, and do not refund failed or canceled reads. */
export function guardManagedAssetSource(source:AssetByteSource,assertCurrent:()=>void,launchSignal?:AbortSignal):AssetByteSource{
 let bytes=BYTE_BURST,requests=REQUEST_BURST,last=performance.now();
 function check(signal?:AbortSignal){
  assertLaunchActive(launchSignal);assertLaunchActive(signal);
  try{assertCurrent();}catch{assertLaunchActive(launchSignal);assertLaunchActive(signal);throw new ManagedAssetFault('managed_access_changed');}
 }
 function charge(length:number){
  if(!Number.isSafeInteger(length)||length<1)throw new Error('Invalid managed asset request.');
  const now=performance.now(),elapsed=Math.max(0,(now-last)/1000);
  last=Math.max(now,last);
  bytes=Math.min(BYTE_BURST,bytes+elapsed*BYTES_PER_SECOND);
  requests=Math.min(REQUEST_BURST,requests+elapsed*REQUESTS_PER_SECOND);
  if(length>bytes||requests<1)throw new ManagedAssetFault('managed_resource_pressure');
  bytes-=length;requests--;
 }
 async function read(path:string,offset:number|undefined,length:number|undefined,signal?:AbortSignal){
  check(signal);
  const descriptor=source.getDescriptor(path);
  if(!descriptor)throw new Error('Requested managed asset is unavailable.');
  const count=length??descriptor.byteLength;
  if(offset!==undefined&&(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(count)||count<1||offset>descriptor.byteLength-count||!source.readRange))
   throw new Error('Invalid managed asset range.');
  charge(count);
  // Blob arrayBuffer reads cannot be physically interrupted; discard their
  // results if the launch, broker request or entitlement becomes obsolete.
  let result:Uint8Array;
  try{result=offset===undefined?await source.readBytes(path,signal):await source.readRange!(path,offset,count,signal);}
  catch{check(signal);throw new ManagedAssetFault('managed_asset_read_failed');}
  check(signal);
  if(result.byteLength!==count)throw new ManagedAssetFault('managed_asset_read_failed');
  return result;
 }
 return Object.freeze<AssetByteSource>({
  revision:source.revision,supportsRanges:source.supportsRanges,
  list:()=>source.list(),getDescriptor:path=>source.getDescriptor(path),
  readBytes:(path,signal)=>read(path,undefined,undefined,signal),
  ...(source.readRange?{readRange:(path:string,offset:number,length:number,signal?:AbortSignal)=>read(path,offset,length,signal)}:{}),
 });
}
