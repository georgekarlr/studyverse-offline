import {useEffect,useRef,useState} from 'react';
import {TopLayerDialog} from '../ui/TopLayerDialog';
import {Folder,FolderGit2,X,ArrowLeft,Download} from 'lucide-react';
import type {GameModuleFile} from '../../types/study';
import {reviewGithubPullEntries,type PullAssetDigest,type PullChange} from '../../engine/githubPullReview';
import {browseRepository,browseFolder,importFolder,parseRepository,GithubAccessError,type RepoBrowse,type RepoTreeEntry,type FolderImport} from '../../services/githubFolderImport';
import {requestPrivateGithubAccess,releasePrivateGithub,PrivateGithubError,type PrivateGithubAccess} from '../../services/githubPrivateImport';
import {useAuth} from '../../auth/AuthProvider';
type Props={
  open:boolean;
  onClose:()=>void;
  onImport:(result:FolderImport)=>Promise<void>;
  mode?:'import'|'pull';
  localFiles?:readonly GameModuleFile[];
  localAssets?:readonly PullAssetDigest[];
};
type Location={name:string;sha:string;tree:RepoTreeEntry[]};
const EMPTY_ASSETS:readonly PullAssetDigest[]=[];
export function GithubRepoImportModal({open,onClose,onImport,mode='import',localFiles=[],localAssets=EMPTY_ASSETS}:Props){
  const pulling=mode==='pull';
  const [pendingPull,setPendingPull]=useState<FolderImport|null>(null);
  const [confirmReplace,setConfirmReplace]=useState(false);
  const [changes,setChanges]=useState<PullChange[]>([]);
  const auth=useAuth();
  const [url,setUrl]=useState(''),[branch,setBranch]=useState(''),[repo,setRepo]=useState<RepoBrowse|null>(null),[trail,setTrail]=useState<Location[]>([]);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[permission,setPermission]=useState(false),[progress,setProgress]=useState(''),[saving,setSaving]=useState(false);
  const controller=useRef<AbortController|null>(null);
  const grant=useRef<PrivateGithubAccess|null>(null);
  const release=()=>{const previous=grant.current;grant.current=null;if(previous)void releasePrivateGithub(previous);};
  const reset=()=>{setPendingPull(null);setChanges([]);setConfirmReplace(false);release();controller.current?.abort();controller.current=null;setRepo(null);setTrail([]);setError('');setPermission(false);setProgress('');setBusy(false);};
  useEffect(()=>{if(!open){reset();setUrl('');setBranch('');}return()=>{controller.current?.abort();release();};},[open]);
  useEffect(()=>{
    if(!pendingPull){setChanges([]);return;}
    let active=true;
    void reviewGithubPullEntries({
      localFiles,
      incomingFiles:pendingPull.files,
      localAssets,
      incomingAssets:pendingPull.assets,
    }).then(next=>{if(active)setChanges(next);});
    return()=>{active=false;};
  },[pendingPull,localFiles,localAssets]);
  const run=async(work:(signal:AbortSignal)=>Promise<void>,retryAuthorization=false)=>{
    controller.current?.abort();const c=new AbortController();controller.current=c;
    setBusy(true);setError('');setPermission(false);setProgress('');
    try{await work(c.signal);}catch(e){if(!c.signal.aborted){setError(e instanceof Error?e.message:'GitHub request failed.');setPermission(retryAuthorization||(e instanceof GithubAccessError&&e.status===404)||(e instanceof PrivateGithubError&&[401,403,404,503].includes(e.status)));}}
    finally{if(controller.current===c){controller.current=null;setBusy(false);}}
  };
  const browse=()=>{release();setRepo(null);setTrail([]);void run(async signal=>{const result=await browseRepository(url,branch,signal);if(signal.aborted)return;setRepo(result);setBranch(result.branch);setTrail([{name:'Repository root',sha:result.rootSha,tree:result.tree}]);});};
  const authorize=()=>{const owner=auth.record?.owner;if(!owner||auth.mode!=='online'){setError('Verify StudyVerse membership online before requesting private access.');return;}release();setRepo(null);setTrail([]);void run(async signal=>{setProgress('Complete GitHub authorization in the opened window. Return here if an error appears.');const parsed=parseRepository(url);const access=await requestPrivateGithubAccess(owner,parsed.owner+'/'+parsed.repo,signal);if(signal.aborted){void releasePrivateGithub(access);return;}grant.current=access;try{const result=await browseRepository(url,branch,signal,access);if(signal.aborted)return;setRepo(result);setBranch(result.branch);setTrail([{name:'Repository root',sha:result.rootSha,tree:result.tree}]);}catch(e){if(grant.current===access)release();throw e;}},true);};
  const current=trail[trail.length-1];
  const declaresManifest=(location:Location|undefined)=>Boolean(location?.tree.some(e=>e.type==='blob'&&(e.path==='studyverse.game.json'||e.path.endsWith('.studyverse-module.json'))));
  const parentHasManifest=trail.length>1&&declaresManifest(trail[trail.length-2])&&!declaresManifest(current);
  const enter=(entry:RepoTreeEntry)=>{if(!repo)return;void run(async signal=>{const tree=await browseFolder(repo,entry.sha,signal);if(!signal.aborted)setTrail(old=>[...old,{name:entry.path,sha:entry.sha,tree}]);});};
  const load=()=>{if(!repo||!current)return;void run(async signal=>{const result=await importFolder(repo,current.sha,signal,(done,total)=>setProgress(done+' of '+total+' files loaded'));if(signal.aborted)return;if(pulling){setPendingPull(result);setConfirmReplace(false);release();return;}setSaving(true);setProgress('Saving local project…');try{await onImport(result);if(!signal.aborted){release();onClose();}}finally{setSaving(false);}});};
  const applyPull=async()=>{
    if(!pendingPull||!confirmReplace||saving)return;
    setSaving(true);setError('');
    try{await onImport(pendingPull);onClose();}catch(e){setError(e instanceof Error?e.message:'Could not apply pull.');}finally{setSaving(false);}
  };
  if(!open)return null;
  return <TopLayerDialog titleId="github-import-title" busy={saving} onCancel={()=>{reset();onClose();}}>
    <section className="app-top-layer-panel holo-modal w-full min-w-0 rounded-2xl">
      <header className="app-top-layer-heading p-4 sm:p-5 flex items-center justify-between"><h2 id="github-import-title" className="flex gap-2 items-center text-lg font-bold">{pulling?<Download/>:<FolderGit2/>}{pulling?'Pull from GitHub':'Import from GitHub'}</h2><button aria-label="Close GitHub importer" disabled={saving} onClick={()=>{reset();onClose();}}><X/></button></header>
      <div className="app-top-layer-body p-4 sm:p-5 space-y-4">
      <p className="text-sm">{pulling?'Load a fresh folder snapshot into this editor. Review all source and binary asset differences before replacing the current files. Nothing is linked or synchronized.':'Browse a public repository without signing in. Imported projects are independent local copies.'}</p>
      {!pendingPull&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();browse();}}>
        <label className="block text-sm">Repository URL<input required disabled={saving} value={url} onChange={e=>{reset();setUrl(e.target.value);setBranch('');}} placeholder="https://github.com/owner/repository" className="block w-full rounded-lg border border-slate-500/30 bg-transparent p-2"/></label>
        <label className="block text-sm">Branch (optional)<input list="github-import-branches" disabled={saving} value={branch} onChange={e=>{reset();setBranch(e.target.value);}} placeholder="Default branch" className="block w-full rounded-lg border border-slate-500/30 bg-transparent p-2"/><datalist id="github-import-branches">{repo?.branches.map(b=><option key={b} value={b}/>)}</datalist></label>
        <button disabled={busy||!navigator.onLine} className="holo-btn-primary rounded-lg px-4 py-2 disabled:opacity-50">Browse repository</button>
      </form>}
      {!navigator.onLine&&<p>Connect to the internet to browse GitHub.</p>}
      {error&&<p role="alert" className="text-sm text-amber-600 dark:text-amber-300">{error}</p>}
      {permission&&<div className="space-y-2"><p className="text-sm">Check the URL and branch. If this repository is private, request temporary repository permission. Import only reads files, even if the dedicated GitHub App also has permission to push. You or the repository administrator must grant the App access on GitHub.</p><button disabled={busy||auth.mode!=='online'} className="holo-btn-secondary rounded-lg px-3 py-2" onClick={authorize}>Request GitHub Access</button></div>}
      {!pendingPull&&repo?.access&&<div className="flex items-center justify-between gap-2 text-sm"><span>Temporary private repository permission</span><button disabled={saving} className="underline" onClick={reset}>Release permission</button></div>}
      {!pendingPull&&current&&<div className="space-y-3">
        <div className="flex gap-2 items-center"><button disabled={busy||trail.length===1} onClick={()=>setTrail(old=>old.slice(0,-1))} aria-label="Parent folder"><ArrowLeft size={16}/></button><span className="text-sm break-all">{trail.map(p=>p.name).join(' / ')}</span></div>
        <div className="rounded-xl border border-slate-500/30 max-h-60 overflow-y-auto">
        {current.tree.filter(e=>e.type==='tree').map(e=><button key={e.path} disabled={busy} onClick={()=>enter(e)} className="flex items-center gap-2 w-full text-left p-2 hover:bg-slate-500/10"><Folder size={16}/>{e.path}</button>)}
        {!current.tree.some(e=>e.type==='tree')&&<p className="p-2 text-sm">No nested folders.</p>}
        </div>
        {!pulling&&declaresManifest(current)&&<p className="text-xs text-emerald-700 dark:text-emerald-300">Game metadata found in this folder.</p>}
        {!pulling&&parentHasManifest&&<div className="space-y-2 rounded-xl border border-amber-500/40 p-3 text-sm"><p>Game metadata is in the parent folder. Import the complete game folder to preserve its entry point and supported study settings.</p><button type="button" disabled={busy} className="holo-btn-secondary rounded-lg px-3 py-2" onClick={()=>setTrail(old=>old.slice(0,-1))}>Choose parent game folder</button></div>}
        <p className="text-xs">Select the complete game folder, not just its source subfolder. Nested Vanilla JavaScript (.js), CSS, JSON, HTML, and supported binary asset files (up to 4 MiB each, 24 MiB folder limit) are included; studyverse.lock.json is verified automatically. Git LFS pointers are rejected—use local folder drop or .studyverse-package.zip for large assets. No remote reference is saved.</p>
        <button disabled={busy} onClick={load} className="holo-btn-primary w-full rounded-xl p-3 disabled:opacity-50">{pulling?'Review selected folder':'Load selected folder into IDE'}</button>
      </div>}
      {pendingPull&&<div className="space-y-3">
        <div className="flex flex-wrap gap-2 text-xs font-medium">{(['added','changed','removed','unchanged'] as const).map(kind=><span key={kind} className="rounded-lg border border-slate-500/30 px-2 py-1 capitalize">{kind}: {changes.filter(c=>c.kind===kind).length}</span>)}</div>
        <p className="text-sm">The selected folder will replace the current editor files and assets. Local-only files and unsaved edits can be lost from the editor. Saved library source is unchanged until you select Save. Export or save your work first if needed.</p>
        {pendingPull.skipped>0&&<p className="text-xs text-amber-600 dark:text-amber-300">{pendingPull.skipped} unsupported entries were skipped. They are not part of the incoming snapshot.</p>}
        <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-500/30 divide-y divide-slate-500/20">{changes.map(c=><div key={c.path} className="flex min-w-0 gap-2 justify-between p-2 text-xs"><span className="min-w-0 break-all font-mono">{c.path}{c.resource?' (asset)':''}</span><span className={'shrink-0 capitalize '+(c.kind==='removed'?'text-amber-600 dark:text-amber-300':'')}>{c.kind}</span></div>)}</div>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={confirmReplace} disabled={saving} onChange={e=>setConfirmReplace(e.target.checked)}/><span>Replace the current editor files and assets, including unsaved changes and local-only files.</span></label>
        <div className="flex flex-wrap gap-2"><button disabled={saving} onClick={()=>{reset();}} className="holo-btn-secondary rounded-xl px-4 py-2">Back to repository</button><button disabled={!confirmReplace||saving} onClick={()=>void applyPull()} className="holo-btn-primary rounded-xl px-4 py-2 disabled:opacity-50">{saving?'Applying…':'Apply pull to editor'}</button></div>
      </div>}
      {busy&&<p role="status" className="text-sm">{progress||'Loading GitHub…'}</p>}
      </div>
    </section>
  </TopLayerDialog>;
}
