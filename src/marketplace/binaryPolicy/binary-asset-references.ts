/** Exact package-local asset resolution shared by GLB, glTF and Wavefront.
 * Normalize only project-relative paths; never resolve a network URI. */
function invalid():never{throw new Error('Invalid packaged asset reference.');}
export function resolveLocal(path:string,uri:string):string{
 if(!uri||/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(uri)||uri.startsWith('/')||uri.startsWith('\\'))invalid();
 const parts=path.split('/');parts.pop();
 for(const part of uri.replace(/\\/g,'/').split('/')){
  if(!part||part==='.')continue;
  if(part==='..'){if(!parts.length)invalid();parts.pop();}
  else parts.push(part);
 }
 const resolved=parts.join('/').normalize('NFC');
 if(!resolved||resolved.length>240||/[\\:%?#\u0000-\u001f\u007f]/u.test(resolved)||
  resolved.split('/').some(p=>!p||p==='.'||p==='..'||p!==p.trim()))invalid();
 return resolved;
}
export function requireLocalPath(path:string,uri:string,assets:ReadonlyMap<string,number>,extensions?:ReadonlySet<string>):string{
 const resolved=resolveLocal(path,uri);
 if(!assets.has(resolved)||(extensions&&!extensions.has(resolved.slice(resolved.lastIndexOf('.')+1).toLowerCase())))invalid();
 return resolved;
}
export function requireLocalAsset(path:string,uri:string,assets:ReadonlyMap<string,number>,extensions?:ReadonlySet<string>):number{
 return assets.get(requireLocalPath(path,uri,assets,extensions))!;
}
