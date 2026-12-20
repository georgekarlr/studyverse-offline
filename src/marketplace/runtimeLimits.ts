import {marketplaceBinaryPackageEnabled} from './releasePolicy';
import {isRuntimeFingerprint,type RuntimeFingerprint,type RuntimeFormat} from './domain';
export const MARKETPLACE_MAX_HTML_BYTES=14*1024*1024;
export const RUNNABLE_PACKAGE_MAX_BYTES=2*1024*1024*1024;
// Current temporary storage cap for new uploads. Leave existing receipts,
// downloads and locally prepared packages readable independently of this cap.
export const MARKETPLACE_STAGING_MIB=RUNNABLE_PACKAGE_MAX_BYTES/(1024*1024);
export function publicationSizeWarning(bytes:number):string|null{
 return bytes>MARKETPLACE_STAGING_MIB*1024*1024
  ?`This game exceeds the ${MARKETPLACE_STAGING_MIB} MiB upload limit. You can still Live Test it locally. Reduce the game size and prepare it again to publish.`
  :null;
}
export function marketplaceRuntimeByteLimit():number{return marketplaceBinaryPackageEnabled()?RUNNABLE_PACKAGE_MAX_BYTES:MARKETPLACE_MAX_HTML_BYTES;}
/** Metadata and terminal cleanup remain readable after a format rollback. */
export function isRuntimeWithinFormatLimit(runtime:RuntimeFingerprint):boolean{
 if(!isRuntimeFingerprint(runtime))return false;
 return runtime.byteLength<=(runtime.format==='binary-v1'?RUNNABLE_PACKAGE_MAX_BYTES:MARKETPLACE_MAX_HTML_BYTES);
}
export function isSupportedRuntime(runtime:RuntimeFingerprint):boolean{
 return isRuntimeWithinFormatLimit(runtime)&&(runtime.format!=='binary-v1'||marketplaceBinaryPackageEnabled());
}
/** Used only on locally prepared bytes to declare the format. Installation
 * and server validation use the declared immutable fingerprint instead. */
export async function preparedRuntimeFormat(bytes:Blob):Promise<RuntimeFormat>{
 return new TextDecoder().decode(await bytes.slice(0,8).arrayBuffer())==='SVRUN001'?'binary-v1':'html-v1';
}
