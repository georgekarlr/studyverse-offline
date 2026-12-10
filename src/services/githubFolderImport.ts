import type {GameModuleFile} from '../types/study';
import {getUniversalAssetFormatCapability} from '../engine/runtime/assets/assetFormatRegistry';
import {readPrivateGithub,type PrivateGithubAccess} from './githubPrivateImport';
export type RepoTreeEntry={path:string;mode:string;type:'tree'|'blob'|'commit';sha:string;size?:number};
export type RepoBrowse={owner:string;repo:string;branch:string;tree:RepoTreeEntry[];rootSha:string;branches:string[];access?:PrivateGithubAccess};
export type FolderImportAsset={path:string;bytes:Uint8Array};
export type FolderImport={files:GameModuleFile[];assets?:FolderImportAsset[];skipped:number};
export class GithubAccessError extends Error{constructor(public status:number,message:string){super(message);}}
const MAX_SOURCE_FILE_BYTES=1024*1024;
const MAX_SOURCE_TOTAL_BYTES=8*1024*1024;
const MAX_ASSET_FILE_BYTES=4*1024*1024;
const MAX_FOLDER_TOTAL_BYTES=24*1024*1024;
const LFS_PREFIX='version https://git-lfs.github.com/spec/v1';
const segment=/^[A-Za-z0-9_.-]+$/;
export function parseRepository(input:string){
  const raw=input.trim();let parts:string[];
  if(raw.includes('://')){const u=new URL(raw);if(u.protocol!=='https:'||u.hostname!=='github.com'||u.port||u.username||u.password||u.search||u.hash)throw new Error('Use a GitHub repository URL.');parts=u.pathname.split('/').filter(Boolean);}
  else parts=raw.split('/');
  if(parts.length!==2||parts.some(p=>!segment.test(p)||p==='.'||p==='..'))throw new Error('Enter a repository URL or owner/repository.');
  const repo=parts[1].replace(/\.git$/i,'');if(!repo||repo==='.'||repo==='..')throw new Error('Invalid repository.');
  return {owner:parts[0],repo};
}
const base=(owner:string,repo:string)=>'/repos/'+encodeURIComponent(owner)+'/'+encodeURIComponent(repo);
const shaValid=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{40}$/i.test(v);
const pathValid=(p:string)=>typeof p==='string'&&p.length<=1024&&p.trim()===p&&!/[\\\x00-\x1f\x7f]/.test(p)&&p.split('/').every(s=>s&&s!=='.'&&s!=='..');
async function get<T>(path:string,signal:AbortSignal,access?:PrivateGithubAccess):Promise<T>{
  if(access)return readPrivateGithub<T>(access,path,signal);
  const res=await fetch('https://api.github.com'+path,{signal,credentials:'omit',cache:'no-store',headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});
  if(!res.ok)throw new GithubAccessError(res.status,res.status===404?'Repository or branch not found, or permission is required.':res.status===403||res.status===429?'GitHub access is limited. Try again after the rate limit resets.':'GitHub request failed ('+res.status+').');
  return await res.json() as T;
}
async function readTree(owner:string,repo:string,sha:string,signal:AbortSignal,recursive=false,access?:PrivateGithubAccess){
  if(!shaValid(sha))throw new Error('Invalid repository revision.');
  const result=await get<{tree:RepoTreeEntry[];truncated:boolean}>(base(owner,repo)+'/git/trees/'+sha+(recursive?'?recursive=1':''),signal,access);
  if(result.truncated||!Array.isArray(result.tree))throw new Error('GitHub returned an incomplete folder tree. Choose a smaller folder.');
  if(result.tree.some(e=>!pathValid(e.path)||!shaValid(e.sha)))throw new Error('Invalid repository path or revision.');
  return result.tree;
}
export async function browseRepository(input:string,branch:string,signal:AbortSignal,access?:PrivateGithubAccess):Promise<RepoBrowse>{
  const {owner,repo}=parseRepository(input);
  const meta=await get<{private:boolean;default_branch:string}>(base(owner,repo),signal,access);
  if(meta.private!==(access?true:false))throw new GithubAccessError(404,'Repository permission is required.');
  const selected=branch.trim()||meta.default_branch;if(!selected)throw new Error('This repository has no default branch.');
  const commit=await get<{commit:{tree:{sha:string}}}>(base(owner,repo)+'/commits/'+encodeURIComponent(selected),signal,access);
  const rootSha=commit.commit.tree.sha;
  const branches=await get<Array<{name:string}>>(base(owner,repo)+'/branches?per_page=100',signal,access).then(items=>items.map(b=>b.name)).catch(e=>{if(signal.aborted)throw e;return [selected];});
  return {owner,repo,branch:selected,rootSha,branches:Array.from(new Set([selected,...branches])),tree:await readTree(owner,repo,rootSha,signal,false,access),access};
}
export const browseFolder=(repo:RepoBrowse,sha:string,signal:AbortSignal)=>readTree(repo.owner,repo.repo,sha,signal,false,repo.access);
const isIgnored=(p:string)=>p.split('/').some(s=>['node_modules','.git','dist','build'].includes(s)||s.startsWith('.'));
const supportedSource=(p:string)=>/\.(js|css|json|html|htm)$/i.test(p)&&!isIgnored(p);
const supportedAsset=(p:string)=>!supportedSource(p)&&getUniversalAssetFormatCapability(p)!==null&&!isIgnored(p);
function hasLfsPointerBytes(bytes:Uint8Array):boolean{
  if(bytes.length<LFS_PREFIX.length)return false;
  let head='';
  for(let i=0;i<LFS_PREFIX.length;i++)head+=String.fromCharCode(bytes[i]);
  return head===LFS_PREFIX;
}
function decodeBase64Blob(raw:string):Uint8Array{
  const binary=atob(raw.replace(/\s/g,''));
  const bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  return bytes;
}
export async function importFolder(repo:RepoBrowse,sha:string,signal:AbortSignal,onProgress:(done:number,total:number)=>void):Promise<FolderImport>{
  const entries=await readTree(repo.owner,repo.repo,sha,signal,true,repo.access);
  const blobEntries=entries.filter(e=>e.type==='blob'&&(e.mode==='100644'||e.mode==='100755'));
  const sourceEntries=blobEntries.filter(e=>supportedSource(e.path));
  const assetEntries=blobEntries.filter(e=>supportedAsset(e.path));
  const totalSelected=sourceEntries.length+assetEntries.length;
  const skipped=entries.filter(e=>e.type!=='tree').length-totalSelected;
  if(!sourceEntries.length)throw new Error('No supported IDE source files in this folder.');
  if(!sourceEntries.some(e=>/\.js$/i.test(e.path)))throw new Error('Select a folder with a JavaScript (.js) entry for the current IDE.');
  if(totalSelected>200){
    throw new Error('Folder exceeds the GitHub import limit of 200 entries. Choose a smaller folder or use .studyverse-package.zip.');
  }
  if(sourceEntries.some(e=>!Number.isSafeInteger(e.size)||e.size!<0||e.size!>MAX_SOURCE_FILE_BYTES)||sourceEntries.reduce((n,e)=>n+(e.size||0),0)>MAX_SOURCE_TOTAL_BYTES){
    throw new Error('Source files exceed the GitHub import limit (1 MiB per file, 8 MiB source total).');
  }
  if(assetEntries.some(e=>!Number.isSafeInteger(e.size)||e.size!<=0||e.size!>MAX_ASSET_FILE_BYTES)){
    throw new Error('Binary asset exceeds the 4 MiB GitHub Blob API import limit. Use local folder drop or .studyverse-package.zip instead.');
  }
  const combinedTotal=sourceEntries.reduce((n,e)=>n+(e.size||0),0)+assetEntries.reduce((n,e)=>n+(e.size||0),0);
  if(combinedTotal>MAX_FOLDER_TOTAL_BYTES){
    throw new Error('Folder exceeds the 24 MiB GitHub import limit. Choose a smaller folder or use .studyverse-package.zip.');
  }
  const loaded:GameModuleFile[]=[];
  const loadedAssets:FolderImportAsset[]=[];
  const seen=new Set<string>();
  let done=0;
  for(const e of sourceEntries){
    const lower=e.path.toLowerCase();
    if(seen.has(lower))throw new Error('Duplicate repository path.');
    seen.add(lower);
    const blob=await get<{encoding:string;content:string;size:number;sha:string}>(base(repo.owner,repo.repo)+'/git/blobs/'+e.sha,signal,repo.access);
    if(blob.sha!==e.sha||blob.encoding!=='base64'||blob.size!==e.size||typeof blob.content!=='string')throw new Error('GitHub returned an invalid file.');
    const bytes=decodeBase64Blob(blob.content);
    if(bytes.length!==e.size)throw new Error('Incomplete GitHub file.');
    const content=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    if(content.includes('\u0000')||content.startsWith(LFS_PREFIX)){
      throw new Error('Folder contains a Git LFS pointer or null-byte file that cannot be downloaded automatically via the GitHub API. Use a local folder drop or .studyverse-package.zip.');
    }
    loaded.push({path:e.path,content});
    done+=1;
    onProgress(done,totalSelected);
  }
  for(const e of assetEntries){
    const lower=e.path.toLowerCase();
    if(seen.has(lower))throw new Error('Duplicate repository path.');
    seen.add(lower);
    const blob=await get<{encoding:string;content:string;size:number;sha:string}>(base(repo.owner,repo.repo)+'/git/blobs/'+e.sha,signal,repo.access);
    if(blob.sha!==e.sha||blob.encoding!=='base64'||blob.size!==e.size||typeof blob.content!=='string')throw new Error('GitHub returned an invalid binary asset.');
    const bytes=decodeBase64Blob(blob.content);
    if(bytes.length!==e.size)throw new Error('Incomplete GitHub binary asset.');
    if(hasLfsPointerBytes(bytes)){
      throw new Error('Folder contains a Git LFS pointer ("'+e.path+'"). GitHub Blob API cannot fetch LFS binaries automatically; use a local folder drop or .studyverse-package.zip.');
    }
    loadedAssets.push({path:e.path,bytes});
    done+=1;
    onProgress(done,totalSelected);
  }
  return {files:loaded,...(loadedAssets.length?{assets:loadedAssets}:{}),skipped};
}
