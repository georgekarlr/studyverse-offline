/** Accept only private storage destinations used by the authorized Worker.
 * Backblaze B2 is restricted to the exact regional endpoint and nonempty
 * object path in the configured bucket.
 * Callers still own authorization, lifetime, MIME and byte checks.
 */
const backblazeHost='s3.us-west-004.backblazeb2.com';
const backblazeBucketPath='/ceintelly-studyverse/';
export function safePrivateStorageUrl(input:unknown):string|null{
 if(typeof input!=='string')return null;
 try{
  const url=new URL(input);
  if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
  if(url.hostname===backblazeHost&&url.pathname.startsWith(backblazeBucketPath)&&
     url.pathname.length>backblazeBucketPath.length)return url.href;
  return null;
 }catch{return null}
}
