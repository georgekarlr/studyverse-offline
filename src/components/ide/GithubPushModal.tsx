import {useEffect,useRef,useState} from 'react';
import {GitBranch,Upload,X} from 'lucide-react';
import {useAuth} from '../../auth/AuthProvider';
import {parseRepository} from '../../services/githubFolderImport';
import {requestPrivateGithubAccess,releasePrivateGithub,readPrivateGithub,reviewGithubPush,confirmGithubPush,type GithubPushInput,type GithubPushReview,type PrivateGithubAccess} from '../../services/githubPrivateImport';
import type {PackageDependencyLock} from '../../engine/runtime/universal/moduleGraphResolver';
import type {GameModuleFile} from '../../types/study';
export type GithubPushAsset={path:string;bytes:Uint8Array};
type Props={
  files:GameModuleFile[];
  assets?:readonly GithubPushAsset[];
  dependencyLock?:PackageDependencyLock;
  onClose:()=>void;
};
type Review={input:GithubPushInput;remote:GithubPushReview};
const MAX_GITHUB_PUSH_ASSET_BYTES=4*1024*1024;
const MAX_GITHUB_PUSH_TOTAL_BYTES=24*1024*1024;
function encodeChunkedBase64(bytes:Uint8Array):string{
  const CHUNK=0x8000;
  let binary='';
  for(let i=0;i<bytes.length;i+=CHUNK){
    binary+=String.fromCharCode(...bytes.subarray(i,Math.min(bytes.length,i+CHUNK)));
  }
  return btoa(binary);
}
export function GithubPushModal({files,assets=[],dependencyLock,onClose}:Props){
  const auth=useAuth();
  const owner=auth.record?.owner;
  const [url,setUrl]=useState(''),[branch,setBranch]=useState(''),[folder,setFolder]=useState(''),[message,setMessage]=useState('Update project from StudyVerse Offline');
  const [branches,setBranches]=useState<string[]>([]),[visibility,setVisibility]=useState<'public'|'private'|null>(null),[authorized,setAuthorized]=useState(false),[review,setReview]=useState<Review|null>(null);
  const [busy,setBusy]=useState<'authorize'|'review'|'push'|null>(null),[error,setError]=useState(''),[result,setResult]=useState<{repo:string;commit:string;unchanged:boolean}|null>(null);
  const grant=useRef<PrivateGithubAccess|null>(null),controller=useRef<AbortController|null>(null),operation=useRef(false),mounted=useRef(true);
  const release=()=>{const g=grant.current;grant.current=null;if(g)void releasePrivateGithub(g);};
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;controller.current?.abort();release();};},[owner]);
  const online=Boolean(owner&&auth.eligible&&auth.mode==='online'&&navigator.onLine);
  const reset=()=>{release();setAuthorized(false);setBranches([]);setVisibility(null);setReview(null);setResult(null);setError('');};
  const run=async(kind:'authorize'|'review'|'push',work:(signal:AbortSignal)=>Promise<void>)=>{
    if(operation.current)return;
    operation.current=true;const c=new AbortController();controller.current=c;setBusy(kind);setError('');
    try{await work(c.signal);}catch(e){if(mounted.current&&!c.signal.aborted)setError(e instanceof Error?e.message:'GitHub operation failed.');}
    finally{if(controller.current===c){controller.current=null;operation.current=false;if(mounted.current)setBusy(null);}}
  };
  const authorize=()=>{if(!owner||!online)return;reset();void run('authorize',async signal=>{
    const parsed=parseRepository(url),repo=parsed.owner+'/'+parsed.repo;
    const g=await requestPrivateGithubAccess(owner,repo,signal,'push');
    if(signal.aborted){void releasePrivateGithub(g);return;}
    grant.current=g;
    try{
      const prefix='/repos/'+encodeURIComponent(parsed.owner)+'/'+encodeURIComponent(parsed.repo);
      const meta=await readPrivateGithub<{default_branch:string;private:boolean}>(g,prefix,signal);
      const options=await readPrivateGithub<Array<{name:string}>>(g,prefix+'/branches?per_page=100',signal).catch(()=>[]);
      if(signal.aborted)return;
      setVisibility(meta.private?'private':'public');setBranches(Array.from(new Set([meta.default_branch,...options.map(b=>b.name)].filter(Boolean))));setBranch(old=>old||meta.default_branch);setAuthorized(true);
    }catch(e){if(grant.current===g)release();throw e;}
  });};
  const includesLock=Boolean(dependencyLock&&dependencyLock.packages.length>0&&!files.some(f=>f.path==='studyverse.lock.json'));
  const totalPushCount=files.length+(includesLock?1:0)+assets.length;
  const reviewPush=()=>{const g=grant.current;if(!g||!owner||!online)return;setReview(null);setResult(null);
    let encodedAssets:Array<{path:string;contentBase64:string}>|undefined;
    if(assets.length>0){
      const encoder=new TextEncoder();
      let combinedBytes=files.reduce((sum,f)=>sum+encoder.encode(f.content).byteLength,0);
      for(const asset of assets){
        if(asset.bytes.byteLength>MAX_GITHUB_PUSH_ASSET_BYTES){
          setError(`Asset "${asset.path}" exceeds the 4 MiB GitHub Blob API push limit. Export a .studyverse-package.zip instead.`);
          return;
        }
        combinedBytes+=asset.bytes.byteLength;
      }
      if(combinedBytes>MAX_GITHUB_PUSH_TOTAL_BYTES){
        setError('Combined project exceeds the 24 MiB GitHub push limit. Export a .studyverse-package.zip instead.');
        return;
      }
      encodedAssets=assets.map(a=>({path:a.path,contentBase64:encodeChunkedBase64(a.bytes)}));
    }
    const pushFiles=files.map(f=>({path:f.path,content:f.content}));
    if(includesLock&&dependencyLock){
      pushFiles.push({path:'studyverse.lock.json',content:JSON.stringify(dependencyLock,null,2)+'\n'});
    }
    const input:GithubPushInput={
      branch:branch.trim(),
      folder:folder.trim().replace(/\/$/,''),
      message:message.trim(),
      files:pushFiles,
      ...(encodedAssets?{assets:encodedAssets}:{}),
    };
    void run('review',async signal=>{const remote=await reviewGithubPush(owner,g,input,signal);if(!signal.aborted)setReview({input,remote});});
  };
  const push=()=>{const g=grant.current;if(!g||!owner||!online||!review)return;
    const confirmed=review;setReview(null);
    void run('push',async()=>{
      try{
        const response=await confirmGithubPush(owner,g,confirmed.input,confirmed.remote.plan);
        if(!/^[a-f0-9]{40}$/i.test(response.commit))throw new Error('Push outcome could not be verified. Check GitHub before retrying.');
        if(mounted.current)setResult({repo:confirmed.remote.repo,commit:response.commit,unchanged:response.unchanged});
      }finally{release();if(mounted.current)setAuthorized(false);}
    });
  };
  const invalidate=()=>{setReview(null);setResult(null);setError('');};
  const field='block w-full rounded-lg border border-slate-500/30 bg-transparent p-2';
  return <div role="dialog" aria-modal="true" aria-labelledby="github-push-title" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
    <section className="holo-modal w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl p-5 space-y-4">
      <header className="flex items-center justify-between"><h2 id="github-push-title" className="flex items-center gap-2 text-lg font-bold"><Upload size={20}/>Push to GitHub</h2><button type="button" aria-label="Close push dialog" disabled={busy==='push'} onClick={onClose}><X/></button></header>
      <p className="text-sm">Publish a snapshot of the current editor ({files.length} source file{files.length===1?'':'s'}{assets.length>0?`, ${assets.length} binary asset${assets.length===1?'':'s'}`:''}{includesLock?', plus studyverse.lock.json':''}, including unsaved edits). Choose the destination every time. The local project is not linked to GitHub.</p>
      <label className="block text-sm">Destination repository<input value={url} disabled={Boolean(busy)} onChange={e=>{reset();setUrl(e.target.value);setBranch('');}} placeholder="https://github.com/owner/repository" className={field}/></label>
      <button type="button" disabled={Boolean(busy)||!online||!url.trim()} className="holo-btn-secondary rounded-lg px-3 py-2 disabled:opacity-50" onClick={authorize}>{authorized?'Authorize again':'Authorize GitHub write access'}</button>
      {authorized&&<div className="space-y-3">
        {visibility==='public'&&<p className="text-sm text-amber-600 dark:text-amber-300">Public repository: pushed source will be visible to anyone. Check for secrets or private information before confirming.</p>}
        <label className="block text-sm">Destination branch<input value={branch} list="github-push-branches" disabled={Boolean(busy)} onChange={e=>{invalidate();setBranch(e.target.value);}} className={field}/><datalist id="github-push-branches">{branches.map(b=><option key={b} value={b}/>)}</datalist></label>
        <label className="block text-sm">Destination folder (optional)<input value={folder} disabled={Boolean(busy)} onChange={e=>{invalidate();setFolder(e.target.value);}} placeholder="games/my-project (blank = repository root)" className={field}/></label>
        <label className="block text-sm">Commit message<input value={message} maxLength={500} disabled={Boolean(busy)} onChange={e=>{invalidate();setMessage(e.target.value);}} className={field}/></label>
        <button type="button" disabled={Boolean(busy)||!online||!branch.trim()||!message.trim()||!files.length} onClick={reviewPush} className="holo-btn-primary rounded-lg px-4 py-2 disabled:opacity-50">Review push</button>
      </div>}
      {review&&<div className="space-y-3 rounded-xl border border-slate-500/30 p-3">
        <p className="text-sm font-semibold break-all flex items-center gap-2"><GitBranch size={16}/>{review.remote.repo} / {review.remote.branch} / {review.remote.folder||'root'}</p>
        <p className="text-sm">{review.remote.additions.length} new entries · {review.remote.overwrites.length} existing entries may be overwritten.</p>
        {review.remote.additions.length>0&&<details><summary className="text-sm cursor-pointer">Review new destination paths</summary><ul className="max-h-40 overflow-auto text-xs break-all">{review.remote.additions.map(p=><li key={p}>{p}</li>)}</ul></details>}
        {review.remote.overwrites.length>0&&<details><summary className="text-sm cursor-pointer">Review existing destination paths</summary><ul className="max-h-40 overflow-auto text-xs break-all">{review.remote.overwrites.map(p=><li key={p}>{p}</li>)}</ul></details>}
        <p className="text-xs">Other remote files remain intact. Local deletions and renames do not delete remote files. GitHub branch protection remains enforced. Review expires after two minutes.</p>
        <button type="button" disabled={Boolean(busy)||!online} onClick={push} className="holo-btn-primary w-full rounded-xl p-3 disabled:opacity-50">Confirm and push {totalPushCount} entries</button>
      </div>}
      {!online&&<p className="text-sm">Connect to the internet and verify your StudyVerse membership to push.</p>}
      {busy&&<p role="status" className="text-sm">{busy==='push'?'Publishing commit…':busy==='review'?'Reviewing destination…':'Complete GitHub authorization in the opened window. Return here if an error appears.'}</p>}
      {error&&<p role="alert" className="text-sm text-amber-600 dark:text-amber-300">{error}</p>}
      {result&&<div role="status" className="space-y-2"><p className="text-sm font-semibold">{result.unchanged?'No changes to publish.':'GitHub commit published.'}</p><a href={'https://github.com/'+result.repo+'/commit/'+result.commit} target="_blank" rel="noopener noreferrer" className="underline text-sm">View commit on GitHub</a></div>}
    </section>
  </div>;
}
