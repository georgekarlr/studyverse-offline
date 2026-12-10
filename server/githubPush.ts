export class PushFailure extends Error{constructor(public status:number,message:string){super(message);}}
type FileInput={path:string;content:string};
type AssetInput={path:string;contentBase64:string};
type Entry={path:string;mode:string;type:string;sha:string};
type GitRequest=(suffix:string,method?:string,body?:unknown)=>Promise<any>;
const encoder=new TextEncoder();
const sha=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{40}$/i.test(v);
const MAX_SOURCE_FILE_BYTES=1024*1024;
const MAX_SOURCE_TOTAL_BYTES=8*1024*1024;
const MAX_ASSET_FILE_BYTES=4*1024*1024;
const MAX_PUSH_TOTAL_BYTES=24*1024*1024;
const LFS_PREFIX='version https://git-lfs.github.com/spec/v1';
const SOURCE_EXT=/\.(js|css|json|html|htm)$/i;
const ASSET_EXT=/\.(png|jpg|jpeg|webp|avif|svg|glb|gltf|obj|mtl|stl|bin|ktx2|dds|hdr|wav|mp3|ogg|flac|woff|woff2|ttf|otf|glsl|vert|frag|wgsl|wasm)$/i;
function validPath(path:unknown):path is string{
  return typeof path==='string'&&path.length<=1024&&path.trim()===path&&!/[\\\x00-\x1f\x7f]/.test(path)&&path.split('/').every(p=>p&&p!=='.'&&p!=='..'&&!p.startsWith('.')&&!['node_modules','dist','build'].includes(p.toLowerCase()));
}
function decodeCleanBase64Bytes(raw:unknown):Uint8Array{
  if(typeof raw!=='string')throw new PushFailure(400,'Invalid binary asset encoding.');
  const compact=raw.replace(/\s+/g,'');
  if(!compact||compact.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(compact)){
    throw new PushFailure(400,'Invalid base64 binary asset payload.');
  }
  let bin:string;
  try{bin=atob(compact);}catch{throw new PushFailure(400,'Invalid base64 binary asset payload.');}
  const out=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);
  return out;
}
function startsWithLfsPointer(bytes:Uint8Array):boolean{
  if(bytes.length<LFS_PREFIX.length)return false;
  let head='';
  for(let i=0;i<LFS_PREFIX.length;i++)head+=String.fromCharCode(bytes[i]);
  return head===LFS_PREFIX;
}
export function pushInput(body:any){
  const branch=body.branch,folder=body.folder??'',message=body.message;
  if(typeof branch!=='string'||branch.length>200||!branch||branch.includes('..')||branch.includes('@{')||branch.endsWith('.')||branch.split('/').some((s:string)=>!s||s.startsWith('.')||s.endsWith('.lock'))||!/^[A-Za-z0-9._/-]+$/.test(branch))throw new PushFailure(400,'Enter an existing branch name.');
  if(folder!==''&&!validPath(folder))throw new PushFailure(400,'Invalid destination folder.');
  if(typeof message!=='string'||!message.trim()||message.length>500)throw new PushFailure(400,'Enter a commit message.');
  const rawAssets=body.assets===undefined?[]:body.assets;
  if(!Array.isArray(rawAssets))throw new PushFailure(400,'Invalid binary asset list.');
  if(!Array.isArray(body.files)||!body.files.length||body.files.length+rawAssets.length>200)throw new PushFailure(400,'Choose a project with 1–200 files.');
  const files:FileInput[]=[],assets:AssetInput[]=[],seen=new Set<string>();
  let sourceTotal=0,combinedTotal=0;
  for(const file of body.files){
    if(!validPath(file?.path)||!SOURCE_EXT.test(file.path)||typeof file.content!=='string'||file.content.includes('\u0000')||file.content.startsWith(LFS_PREFIX))throw new PushFailure(400,'Project contains unsupported source paths or contents.');
    const path=folder?folder+'/'+file.path:file.path;
    if(!validPath(path)||seen.has(path.toLowerCase()))throw new PushFailure(400,'Invalid or duplicate destination path.');
    const size=encoder.encode(file.content).length;
    sourceTotal+=size;combinedTotal+=size;
    if(size>MAX_SOURCE_FILE_BYTES||sourceTotal>MAX_SOURCE_TOTAL_BYTES)throw new PushFailure(413,'Source files exceed 1 MiB per file or 8 MiB total.');
    if(combinedTotal>MAX_PUSH_TOTAL_BYTES)throw new PushFailure(413,'Project exceeds 24 MiB total GitHub push limit. Export a .studyverse-package.zip instead.');
    seen.add(path.toLowerCase());
    files.push({path,content:file.content});
  }
  for(const asset of rawAssets){
    if(!validPath(asset?.path)||!ASSET_EXT.test(asset.path))throw new PushFailure(400,'Project contains unsupported binary asset paths.');
    const path=folder?folder+'/'+asset.path:asset.path;
    if(!validPath(path)||seen.has(path.toLowerCase()))throw new PushFailure(400,'Invalid or duplicate destination asset path.');
    const bytes=decodeCleanBase64Bytes(asset.contentBase64);
    if(!bytes.length||startsWithLfsPointer(bytes))throw new PushFailure(400,'Asset contains empty or unsupported Git LFS pointer contents.');
    if(bytes.length>MAX_ASSET_FILE_BYTES)throw new PushFailure(413,'Binary asset exceeds the 4 MiB GitHub Blob API push limit. Export a .studyverse-package.zip instead.');
    combinedTotal+=bytes.length;
    if(combinedTotal>MAX_PUSH_TOTAL_BYTES)throw new PushFailure(413,'Project exceeds 24 MiB total GitHub push limit. Export a .studyverse-package.zip instead.');
    seen.add(path.toLowerCase());
    assets.push({path,contentBase64:String(asset.contentBase64).replace(/\s+/g,'')});
  }
  for(const path of seen){const parts=path.split('/');for(let i=1;i<parts.length;i++)if(seen.has(parts.slice(0,i).join('/')))throw new PushFailure(400,'A file conflicts with a local folder.');}
  files.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  assets.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  return {branch,folder,message:message.trim(),files,assets};
}
export type PushInput=ReturnType<typeof pushInput>;
const refPath=(branch:string)=>branch.split('/').map(encodeURIComponent).join('/');
export async function pushHead(git:GitRequest,branch:string){
  const ref=await git('/git/ref/heads/'+refPath(branch));
  if(ref?.ref!=='refs/heads/'+branch||ref?.object?.type!=='commit'||!sha(ref.object.sha))throw new PushFailure(409,'The destination must be an existing branch in a nonempty repository.');
  return ref.object.sha as string;
}
export async function pushDigest(input:PushInput){const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify(input))));return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}
export async function preparePush(git:GitRequest,input:PushInput){
  const head=await pushHead(git,input.branch);
  const commit=await git('/git/commits/'+head);
  if(!sha(commit?.tree?.sha))throw new PushFailure(502,'Invalid destination tree.');
  const tree=await git('/git/trees/'+commit.tree.sha+'?recursive=1');
  if(tree?.truncated||!Array.isArray(tree?.tree))throw new PushFailure(409,'Destination tree is incomplete. No push was made.');
  const map=new Map<string,Entry>(tree.tree.map((e:Entry)=>[e.path,e]));
  const additions:string[]=[],overwrites:string[]=[];
  const checkTarget=(filePath:string)=>{
    const parts=filePath.split('/');
    for(let i=1;i<parts.length;i++){const parent=map.get(parts.slice(0,i).join('/'));if(parent&&parent.type!=='tree')throw new PushFailure(409,'A destination folder conflicts with a file or submodule.');}
    const existing=map.get(filePath);
    if(existing&&(existing.type!=='blob'||!['100644','100755'].includes(existing.mode)))throw new PushFailure(409,'A destination path conflicts with a folder, symlink or submodule.');
    (existing?overwrites:additions).push(filePath);
    return existing?.mode||'100644';
  };
  const entries=input.files.map(file=>({
    ...file,
    type:'blob',
    mode:checkTarget(file.path),
  }));
  const assetEntries=input.assets.map(asset=>({
    ...asset,
    type:'blob',
    mode:checkTarget(asset.path),
  }));
  return {head,baseTree:commit.tree.sha as string,entries,assetEntries,additions,overwrites};
}
export async function executePush(git:GitRequest,input:PushInput,expectedHead:string){
  const prepared=await preparePush(git,input);
  if(prepared.head!==expectedHead)throw new PushFailure(409,'The destination branch changed. Review the push again.');
  const treeItems:Array<{path:string;type:string;mode:string;content?:string;sha?:string}>=[...prepared.entries];
  for(const asset of prepared.assetEntries){
    const blob=await git('/git/blobs','POST',{content:asset.contentBase64,encoding:'base64'});
    if(!sha(blob?.sha))throw new PushFailure(502,'GitHub did not return a valid binary blob SHA.');
    treeItems.push({path:asset.path,type:'blob',mode:asset.mode,sha:blob.sha});
  }
  const tree=await git('/git/trees','POST',{base_tree:prepared.baseTree,tree:treeItems});
  if(!sha(tree?.sha))throw new PushFailure(502,'GitHub did not return a valid tree.');
  if(tree.sha===prepared.baseTree)return {commit:prepared.head,unchanged:true};
  const commit=await git('/git/commits','POST',{message:input.message,tree:tree.sha,parents:[prepared.head]});
  if(!sha(commit?.sha))throw new PushFailure(502,'GitHub did not return a valid commit.');
  if(await pushHead(git,input.branch)!==prepared.head)throw new PushFailure(409,'The branch changed before publication. Review again.');
  // Never force-update, delete, create branches, or bypass repository protections.
  const result=await git('/git/refs/heads/'+refPath(input.branch),'PATCH',{sha:commit.sha,force:false});
  if(result?.object?.sha!==commit.sha)throw new PushFailure(502,'Push outcome could not be verified. Check the destination branch before retrying.');
  return {commit:commit.sha,unchanged:false};
}
