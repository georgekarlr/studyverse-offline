/** Candidate package-wide ceilings, independent of storage/account quota.
 * These are deterministic work proxies, not measured CPU or memory limits.
 * One ledger per validation attempt, never shared across requests. */
export const MiB=1024*1024;
export const BINARY_WIRE_LIMITS=Object.freeze({
 header:256*1024,guest:12*MiB,asset:256*MiB,totalAssets:2035*MiB,count:256,
 text:8*MiB,svg:2*MiB,wasm:16*MiB,slice:MiB,imageAxis:8192,imagePixels:8192*8192,
});
export const BINARY_PACKAGE_WORK_LIMITS=Object.freeze({
 textBytes:64*MiB, imagePixels:128*MiB, jsonEntries:1000000,
 sessionScalars:16000000, triangles:4000000, structuralRecords:1000000,
 providerReads:262144,textureDecodedBytes:512*MiB,
 wasmBytes:256*MiB,wasmMemoryPages:8192,wasmTableElements:200000,wasmFunctions:100000,
});
type WorkKind=keyof typeof BINARY_PACKAGE_WORK_LIMITS;
export interface BinaryWorkBudget{charge(kind:WorkKind,amount:number):void;}
export function createBinaryWorkBudget():BinaryWorkBudget{
 const used:Record<WorkKind,number>={
  textBytes:0,imagePixels:0,jsonEntries:0,sessionScalars:0,triangles:0,structuralRecords:0,providerReads:0,textureDecodedBytes:0,
  wasmBytes:0,wasmMemoryPages:0,wasmTableElements:0,wasmFunctions:0,
 };
 return {charge(kind,amount){
  if(!Number.isSafeInteger(amount)||amount<0||amount>BINARY_PACKAGE_WORK_LIMITS[kind]-used[kind])
   throw new Error('Runnable package processing budget exceeded.');
  used[kind]+=amount;
 }};
}
