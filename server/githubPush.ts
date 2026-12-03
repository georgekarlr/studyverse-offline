export class PushFailure extends Error{constructor(public status:number,message:string){super(message);}}
type FileInput={path:string;content:string};
type Entry={path:string;mode:string;type:string;sha:string};
type GitRequest=(suffix:string,method?:string,body?:unknown)=>Promise<any>;
const encoder=new TextEncoder();
const sha=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{40}$/i.test(v);
function validPath(path:unknown):path is string{
  return typeof path==='string'&&path.length<=1024&&path.trim()===path&&!/[\\\x00-\x1f\x7f]/.test(path)&&path.split('/').every(p=>p&&p!=='.'&&p!=='..'&&!p.startsWith('.')&&!['node_modules','dist','build'].includes(p.toLowerCase()));
}
export function pushInput(body:any){
  const branch=body.branch,folder=body.folder??'',message=body.message;
  if(typeof branch!=='string'||branch.length>200||!branch||branch.includes('..')||branch.includes('@{')||branch.endsWith('.')||branch.split('/').some((s:string)=>!s||s.startsWith('.')||s.endsWith('.lock'))||!/^[A-Za-z0-9._/-]+$/.test(branch))throw new PushFailure(400,'Enter an existing branch name.');
  if(folder!==''&&!validPath(folder))throw new PushFailure(400,'Invalid destination folder.');
  if(typeof message!=='string'||!message.trim()||message.length>500)throw new PushFailure(400,'Enter a commit message.');
  if(!Array.isArray(body.files)||!body.files.length||body.files.length>200)throw new PushFailure(400,'Choose a project with 1–200 files.');
  const files:FileInput[]=[],seen=new Set<string>();let total=0;
  for(const file of body.files){
    if(!validPath(file?.path)||! /\.(js|jsx|css|json|html|htm)$/i.test(file.path)||typeof file.content!=='string'||file.content.includes('\u0000')||file.content.startsWith('version https://git-lfs.github.com/spec/v1'))throw new PushFailure(400,'Project contains unsupported source paths or contents.');
    const path=folder?folder+'/'+file.path:file.path;
    if(!validPath(path)||seen.has(path))throw new PushFailure(400,'Invalid or duplicate destination path.');
    const size=encoder.encode(file.content).length;total+=size;if(size>1024*1024||total>8*1024*1024)throw new PushFailure(413,'Project exceeds 1 MiB per file or 8 MiB total.');
    seen.add(path);files.push({path,content:file.content});
  }
  for(const path of seen){const parts=path.split('/');for(let i=1;i<parts.length;i++)if(seen.has(parts.slice(0,i).join('/')))throw new PushFailure(400,'A file conflicts with a local folder.');}
  files.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  return {branch,folder,message:message.trim(),files};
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
  const entries=input.files.map(file=>{
    const parts=file.path.split('/');
    for(let i=1;i<parts.length;i++){const parent=map.get(parts.slice(0,i).join('/'));if(parent&&parent.type!=='tree')throw new PushFailure(409,'A destination folder conflicts with a file or submodule.');}
    const existing=map.get(file.path);
    if(existing&&(existing.type!=='blob'||!['100644','100755'].includes(existing.mode)))throw new PushFailure(409,'A destination path conflicts with a folder, symlink or submodule.');
    (existing?overwrites:additions).push(file.path);
    return {...file,type:'blob',mode:existing?.mode||'100644'};
  });
  return {head,baseTree:commit.tree.sha as string,entries,additions,overwrites};
}
export async function executePush(git:GitRequest,input:PushInput,expectedHead:string){
  const prepared=await preparePush(git,input);
  if(prepared.head!==expectedHead)throw new PushFailure(409,'The destination branch changed. Review the push again.');
  const tree=await git('/git/trees','POST',{base_tree:prepared.baseTree,tree:prepared.entries});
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
