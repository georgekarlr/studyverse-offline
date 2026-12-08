import {BOSS_ARENA_REQUIREMENTS} from '../../engine/runtime/sessionRequirements';
import {getSessionSourceRequirements} from '../../engine/runtime/sessionProjectRequirements';
import {isExactBossArena3dSource} from '../../engine/runtime/bossArena3dStarter';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {StudyItemSupportPicker} from './StudyItemSupportPicker';
import {GameFrameworkPicker} from './GameFrameworkPicker';
import {AiPromptGuideModal} from './AiPromptGuideModal';
import {SESSION_STUDY_IDE_POLICY,formatActiveSupportedTypesSummary} from '../../engine/gameIdePolicy';
import {GameModuleLibrary} from './GameModuleLibrary';
import {GameWorkspaceHeader} from './GameWorkspaceHeader';
import {GameSetupStepper} from './GameSetupSteps';
import {readSessionRunnableFile} from '../../engine/runtime/sessionRunnableImport';
import {buildSavedSessionRunnableApp} from '../../engine/runtime/sessionRunnableBuilder';
import {triggerHtmlDownload} from '../../services/studyService';
import {isSessionFrameworkSupported,isSessionEntryPath} from '../../engine/runtime/sessionFrameworkPolicy';
import {CodeEditorPane} from './CodeEditorPane';
import {FileExplorer} from './FileExplorer';
import {IdeConsolePanel} from './IdeConsolePanel';
import {IdeQuickOpenModal} from './IdeQuickOpenModal';
import {IdeShortcutsModal} from './IdeShortcutsModal';
import type {IdeConsoleEntry} from '../games/GeneralModuleGames';
import {mutateSessionFileTree,type SessionFileAction,type SessionFileTree} from '../../engine/runtime/sessionProjectFiles';
import type {DroppedFolderEntryInput} from '../../engine/ideHelpers';
import {SessionLiveTest} from './SessionLiveTest';
import {createBossArena3dStarter} from '../../engine/runtime/bossArena3dStarter';
import {ConfirmDialog} from '../ui/ConfirmDialog';
const sessionPolicy=SESSION_STUDY_IDE_POLICY;
const libraryPolicy={installTargetLabel:'Study Session',emptyStateDescription:'Create a persistent multi-item game in the session IDE.',formatSupportedTypesSummary:formatActiveSupportedTypesSummary,inspectStoredModuleForEditing:(mod:Pick<GameModuleRecord,'supported_types'|'name'>)=>({compatible:true,primaryType:mod.supported_types[0]??'multiple_choice' as const,warningMessage:null})};
function listProjects(repo?:StudyRepository){return repo?[...repo.listSessionSourceProjects(),...repo.listSessionRunnableProjects()]:[];}
import {validateProjectFiles} from '../../engine/multiFileBundler';
import {createDraftSnapshotFromModule,getDirtyFilePaths,isGameProjectDraftDirty,type GameProjectDraftSnapshot} from '../../engine/gameProjectDraft';
import type {StudyItemType,GameModuleFile,GameModuleRecord,GameFrameworkId} from '../../types/study';
import {sameProjectSaveToken as sameToken,type StudyRepository,type ProjectAssetSaveToken} from '../../persistence/repository';

interface Props{repo?:StudyRepository;onModulesChanged?:()=>void;registerNavigationGuard?:(guard:((proceed:()=>void)=>void)|null)=>void;sharedWorkspace?:boolean;onOpenStudyConfigurator?:()=>void;canConfigureStudy?:boolean}
const secondary='holo-btn-secondary rounded-xl px-3 py-2 text-sm font-medium disabled:opacity-50';
const primary='holo-btn-primary rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-50';
function newDraft():GameProjectDraftSnapshot{
  const supportedTypes:StudyItemType[]=[...sessionPolicy.defaultSupportedTypes];
  return {integrationType:'study_session',projectId:undefined,name:sessionPolicy.defaultModuleName,bundleName:'',description:'',framework:'vanilla',supportedTypes,installed:false,...sessionPolicy.buildStarterProject(supportedTypes)};
}

/** Internal session workbench sharing Standard editor, picker, draft identity
 * and repository transaction. No public route until registry activation. */
export function SessionAuthoringWorkspace({repo,onModulesChanged,registerNavigationGuard,sharedWorkspace=false,onOpenStudyConfigurator,canConfigureStudy=false}:Props){
  const [draft,setDraft]=useState(newDraft);
  const [baseline,setBaseline]=useState<GameProjectDraftSnapshot>(()=>structuredClone(draft));
  const [active,setActive]=useState(draft.entryFile);
  const [tabs,setTabs]=useState(()=>draft.files.map(f=>f.path));
  const [folders,setFolders]=useState<string[]>([]),[sidebar,setSidebar]=useState<'explorer'|'search'>('explorer');
  const [jump,setJump]=useState<{filePath:string;line:number;tick:number}|null>(null);
  const [searchFocus,setSearchFocus]=useState(0),[quickOpen,setQuickOpen]=useState(false),[shortcuts,setShortcuts]=useState(false);
  const [panel,setPanel]=useState<'problems'|'console'>('problems'),[consoleEntries,setConsoleEntries]=useState<IdeConsoleEntry[]>([]);
  const logSequence=useRef(0);
  const readVersion=useRef(0);
  const [step,setStep]=useState<'framework'|'types'|'code'>('framework');
  const [guideOpen,setGuideOpen]=useState(false);
  const [run,setRun]=useState(0);
  const [status,setStatus]=useState(''),[error,setError]=useState('');
  const [busy,setBusy]=useState(false),[catalog,setCatalog]=useState(()=>listProjects(repo));
  const [library,setLibrary]=useState(sharedWorkspace);
  const [deleteTarget,setDeleteTarget]=useState<{mod:GameModuleRecord;expected:ProjectAssetSaveToken;retainRunnable:boolean}|null>(null);
  const token=useRef<ProjectAssetSaveToken|null>(null),inFlight=useRef(false),alive=useRef(true);
  const [pending,setPending]=useState<{title:string;description:string;action:()=>void}|null>(null);
  const dirty=isGameProjectDraftDirty(draft,baseline);
  const tree:SessionFileTree={framework:draft.framework,files:draft.files,folders,tabs,active,entryFile:draft.entryFile};
  const liveTree=useRef(tree);liveTree.current=tree;
  const liveDraft=useRef(draft);liveDraft.current=draft;
  const diagnostics=useMemo(()=>validateProjectFiles(draft.framework,draft.files,draft.entryFile,draft.framework==='vanilla',draft.framework==='vanilla'),[draft.framework,draft.files,draft.entryFile]);
  const dirtyPaths=useMemo(()=>getDirtyFilePaths(draft.files,baseline),[draft.files,baseline]);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  function guard(action:()=>void,title='Discard unsaved session changes?'){
    if(inFlight.current)return;
    if(dirty)setPending({title,description:'Your unsaved project changes will be discarded. Saved projects are unchanged.',action});
    else action();
  }
  useEffect(()=>{
    registerNavigationGuard?.(proceed=>guard(proceed));
    return()=>registerNavigationGuard?.(null);
  },[dirty,registerNavigationGuard]);
  useEffect(()=>{
    if(!dirty&&!busy)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return()=>window.removeEventListener('beforeunload',warn);
  },[dirty,busy]);
  function changeWorkspaceTab(tab:'modules'|'ide'){
    if(inFlight.current)return;
    readVersion.current++;
    setLibrary(tab==='modules');setCatalog(listProjects(repo));setError('');
  }
  function apply(next:GameProjectDraftSnapshot,asBaseline:boolean){
    setDraft(next);if(asBaseline)setBaseline(structuredClone(next));
    readVersion.current++;setFolders([]);setJump(null);setSidebar('explorer');setQuickOpen(false);setShortcuts(false);setConsoleEntries([]);setPanel('problems');
    setActive(next.entryFile);setTabs(next.files.map(f=>f.path));setRun(v=>v+1);setError('');
  }
  function selectFramework(framework:GameFrameworkId){
    if(framework===draft.framework||!isSessionFrameworkSupported(framework)||inFlight.current)return;
    const action=()=>apply({...draft,framework,installed:false,sessionRequirements:undefined,...sessionPolicy.buildStarterProject(draft.supportedTypes,framework)},false);
    if(dirty||draft.projectId)setPending({title:'Change session framework?',description:'Replace the current editable source with the selected framework starter. Saved source remains unchanged until you save.',action});else action();
  }
  function regenerate(){
    const action=()=>apply({...draft,...sessionPolicy.buildStarterProject(draft.supportedTypes,draft.framework),installed:false,sessionRequirements:undefined},false);
    if(dirty||draft.projectId)setPending({title:'Reset session starter?',description:'Replace the editable source with a starter. Save to update the stored project.',action});
    else action();
  }
  function open(mod:GameModuleRecord){
    guard(()=>{
      if(!repo)return;
      const latest=repo.listSessionSourceProjects().find(m=>m.id===mod.id);
      const expected=repo.getProjectAssetSaveToken(mod.id);
      if(!latest||!expected){setError('Saved project is no longer available.');return;}
      token.current=expected;apply(createDraftSnapshotFromModule(latest),true);setStep('code');setLibrary(false);setStatus('Opened '+mod.name+'.');
    });
  }
  function create(){
    guard(()=>{token.current=null;apply(newDraft(),true);setStep('framework');setLibrary(false);setStatus('');});
  }
  function createBossArena(){
    guard(()=>{
      token.current=null;apply(createBossArena3dStarter(),true);setStep('code');setLibrary(false);
      setStatus('Boss Arena 3D loaded. Live Test defaults to After Answering and Continuous Completion. Mastery is available. Save and install to play with your Study Sets.');
    });
  }
  function toggle(type:StudyItemType){
    setDraft(prev=>({...prev,supportedTypes:prev.supportedTypes.includes(type)?prev.supportedTypes.length===1?prev.supportedTypes:prev.supportedTypes.filter(t=>t!==type):sessionPolicy.validateSupportedTypes([...prev.supportedTypes,type])}));
  }
  function change(path:string,content:string){setDraft(p=>({...p,files:p.files.map(f=>f.path===path?{...f,content}:f)}));}
  function closeTab(path:string){const next=tabs.filter(t=>t!==path);setTabs(next);if(active===path)setActive(next[0]??'');}
  function openFile(path:string,line?:number){setTabs(prev=>prev.includes(path)?prev:[...prev,path]);setActive(path);if(line!==undefined)setJump(prev=>({filePath:path,line,tick:(prev?.tick??0)+1}));}
  function mutate(action:SessionFileAction){
    if(inFlight.current)return {ok:false,error:'Wait for the current saved operation to finish.'};
    const result=mutateSessionFileTree(liveTree.current,action);
    if(!result.ok){setError(result.error);return result;}
    const next=result.tree;readVersion.current++;
    setDraft(p=>({...p,files:next.files,entryFile:next.entryFile}));setFolders(next.folders);setTabs(next.tabs);setActive(next.active);setError('');
    return {ok:true};
  }
  function beginFileImport(){
    const started=++readVersion.current,snapshot=liveDraft.current,folderSnapshot=JSON.stringify(liveTree.current.folders);
    return (entries:DroppedFolderEntryInput[])=>{
      if(!alive.current||inFlight.current||started!==readVersion.current||snapshot!==liveDraft.current||folderSnapshot!==JSON.stringify(liveTree.current.folders)){if(alive.current)setError('The draft changed during import. Select the files again.');return;}
      const result=mutate({kind:'import',entries});if(result.ok)setStatus('Imported source files into the draft. Save to retain changes.');
    };
  }
  function refresh(mod:GameModuleRecord){
    if(!repo||!alive.current)return;
    token.current=repo.getProjectAssetSaveToken(mod.id);
    const next=createDraftSnapshotFromModule(mod);
    readVersion.current++;
    setDraft(next);setBaseline(structuredClone(next));setCatalog(listProjects(repo));onModulesChanged?.();
  }
  async function save(){
    if(!repo||inFlight.current)return;
    if(!draft.name.trim()||diagnostics.some(d=>d.severity==='error')){setError('Enter a game name and fix project diagnostics before saving.');return;}
    inFlight.current=true;setBusy(true);setError('');
    try{
      const snapshot=structuredClone(draft);
      const mod=await repo.saveSessionSourceProject({id:snapshot.projectId,name:snapshot.name,bundle_name:snapshot.bundleName,description:snapshot.description,game_type:'study_session',framework:snapshot.framework,supported_types:snapshot.supportedTypes,session_requirements:snapshot.sessionRequirements??null,installed:false,source_code:snapshot.files.find(f=>f.path===snapshot.entryFile)?.content??'',files:snapshot.files,entry_file:snapshot.entryFile},token.current);
      refresh(mod);if(alive.current)setStatus(mod.name+' saved. Install the saved revision when ready.');
    }catch(e){if(alive.current)setError(e instanceof Error?e.message:'Save failed.');}
    finally{inFlight.current=false;if(alive.current)setBusy(false);}
  }
  async function install(){
    if(!repo||!token.current||dirty||inFlight.current)return;
    const expected=token.current;
    inFlight.current=true;setBusy(true);setError('');
    try{
      const mod=await repo.setSessionSourceProjectInstalled(expected,!draft.installed);
      refresh(mod);if(alive.current)setStatus(mod.installed?'Session project installed.':'Session project uninstalled.');
    }catch(e){if(alive.current)setError(e instanceof Error?e.message:'Installation failed.');}
    finally{inFlight.current=false;if(alive.current)setBusy(false);}
  }
  function updateCatalog(){if(repo&&alive.current){setCatalog(listProjects(repo));onModulesChanged?.();}}
  async function libraryAction(action:()=>Promise<void>){
    if(!repo||inFlight.current)return;
    inFlight.current=true;setBusy(true);setError('');setStatus('');
    try{await action();}catch(e){if(alive.current)setError(e instanceof Error?e.message:'Session library action failed.');}
    finally{inFlight.current=false;if(alive.current)setBusy(false);}
  }
  function savedRecord(mod:GameModuleRecord){
    const latest=repo?.getSavedSessionProject(mod.id),expected=repo?.getProjectAssetSaveToken(mod.id);
    if(!latest||!expected||expected.assetRevision||JSON.stringify(latest)!==JSON.stringify(mod))throw Error('The saved session project changed. Reopen the library.');
    return {latest,expected};
  }
  function importApp(event:React.ChangeEvent<HTMLInputElement>){
    const file=event.target.files?.[0];event.target.value='';if(!file||!repo)return;
    void libraryAction(async()=>{
      const raw=await readSessionRunnableFile(file);
      if(!alive.current)return;
      const saved=await repo.saveSessionRunnableProject(raw);updateCatalog();
      if(alive.current)setStatus(saved.name+' imported. Install the saved app when ready.');
    });
  }
  function downloadApp(mod:GameModuleRecord){
    void libraryAction(async()=>{
      const {latest,expected}=savedRecord(mod);
      const html=await buildSavedSessionRunnableApp(latest);
      if(!alive.current)return;
      if(!sameToken(expected,repo!.getProjectAssetSaveToken(mod.id)))throw Error('The saved session project changed during export.');
      const slug=latest.name.trim().replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80)||'session-game';
      triggerHtmlDownload(slug+'.studyverse-app.html',html);
      setStatus(latest.name+' exported as a standalone sample session.');
    });
  }
  function toggleLibraryInstall(mod:GameModuleRecord){
    if(mod.id===draft.projectId&&dirty){setError('Save or discard the current draft before changing its installation.');return;}
    void libraryAction(async()=>{
      const {latest,expected}=savedRecord(mod);
      const updated=await repo!.setCatalogGameModuleInstalled(latest,!latest.installed,expected);
      if(updated.id===draft.projectId)refresh(updated);else updateCatalog();
      if(alive.current)setStatus(updated.name+(updated.installed?' installed.':' uninstalled.'));
    });
  }
  function requestDelete(mod:GameModuleRecord,retainRunnable=false){
    if(inFlight.current)return;
    if(retainRunnable&&mod.id===draft.projectId&&dirty){setError('Save or discard unsaved changes before deleting editable code.');return;}
    const action=()=>{try{const {expected}=savedRecord(mod);setDeleteTarget({mod,expected,retainRunnable});}catch(e){setError(e instanceof Error?e.message:'Project unavailable.');}};
    if(mod.id===draft.projectId&&dirty)guard(action);else action();
  }
  function deleteProject(){
    const target=deleteTarget;setDeleteTarget(null);if(!target||!repo)return;
    void libraryAction(async()=>{
      if(target.retainRunnable)await repo.retainSessionRunnableAndDeleteSource(target.expected);
      else await repo.deleteSessionProject(target.expected);
      if(!alive.current)return;
      if(target.mod.id===draft.projectId){token.current=null;apply(newDraft(),true);setStep('framework');}
      updateCatalog();setStatus(target.mod.name+(target.retainRunnable?' retained as a compiled app. Editable code deleted.':' deleted.'));
    });
  }
  function appendConsole(level:IdeConsoleEntry['level'],text:string){
    if(!alive.current)return;
    const entry:IdeConsoleEntry={id:String(++logSequence.current),level,text,timestamp:new Date().toLocaleTimeString()};
    setConsoleEntries(prev=>[...prev.slice(-199),entry]);
    if(level==='error')setPanel('console');
  }
  useEffect(()=>{
    if(library||step!=='code')return;
    function keyboard(event:KeyboardEvent){
      if(event.defaultPrevented||event.isComposing||event.altKey||inFlight.current||pending||deleteTarget||guideOpen||quickOpen||shortcuts)return;
      if(!(event.ctrlKey||event.metaKey))return;
      const key=event.key.toLowerCase();
      if(!event.shiftKey&&key==='p'){event.preventDefault();setQuickOpen(true);}
      else if(event.shiftKey&&key==='f'){event.preventDefault();setSidebar('search');setSearchFocus(v=>v+1);}
      else if(!event.shiftKey&&key==='s'&&repo){event.preventDefault();if(!event.repeat)void save();}
      else if(!event.shiftKey&&key==='enter'){event.preventDefault();if(!event.repeat)setRun(v=>v+1);}
    }
    window.addEventListener('keydown',keyboard);return()=>window.removeEventListener('keydown',keyboard);
  },[library,step,pending,deleteTarget,guideOpen,quickOpen,shortcuts,repo,draft,diagnostics]);
  const current:GameModuleFile|null=draft.files.find(f=>f.path===active)??null;
  return <section className="space-y-4">
    {sharedWorkspace&&<GameWorkspaceHeader policy={sessionPolicy} busy={busy} tab={library?'modules':'ide'} ideStep={step} installedCount={catalog.filter(m=>m.installed).length} totalCount={catalog.length} canConfigureStudy={canConfigureStudy&&catalog.some(m=>m.installed)&&!!onOpenStudyConfigurator} canPushFiles={false} onChangeTab={changeWorkspaceTab} onOpenAiGuide={()=>setGuideOpen(true)} onStartNewGame={create} onOpenStudyConfigurator={()=>{if(!inFlight.current)onOpenStudyConfigurator?.();}}/>}
    {(!sharedWorkspace||!library)&&<header className="holo-card rounded-2xl p-4 space-y-3">{!sharedWorkspace&&<><h1 className="text-lg font-bold">{sessionPolicy.descriptor.label}</h1><p className="text-sm">{sessionPolicy.headerSubtitle}</p><button type="button" className={secondary} disabled={busy} onClick={()=>setGuideOpen(true)}>AI Prompt Guide</button>{repo&&<button type="button" className={secondary} disabled={busy} onClick={()=>{setLibrary(v=>!v);setCatalog(listProjects(repo));setError('');}}>{library?'Back to Editor':'Session Game Library'}</button>}</>}
      {repo&&!library&&<div className="flex flex-wrap gap-2"><button type="button" className={secondary} disabled={busy} onClick={create}>New Session Game</button>{catalog.filter(mod=>!mod.is_compiled_app).map(mod=><button key={mod.id} type="button" className={secondary} disabled={busy} onClick={()=>open(mod)}>{mod.name} · {mod.installed?'Installed':'Draft'}</button>)}</div>}
      {!library&&<><div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><label className="text-xs">Game name<input className="holo-input w-full rounded-xl p-2" value={draft.name} disabled={busy} onChange={e=>setDraft(d=>({...d,name:e.target.value}))}/></label><label className="text-xs">Bundle name<input className="holo-input w-full rounded-xl p-2" value={draft.bundleName} disabled={busy} onChange={e=>setDraft(d=>({...d,bundleName:e.target.value}))}/></label><label className="text-xs sm:col-span-2">Description<textarea className="holo-input w-full rounded-xl p-2" value={draft.description} disabled={busy} onChange={e=>setDraft(d=>({...d,description:e.target.value}))}/></label><label className="text-xs sm:col-span-2">Session progression requirements<select className="holo-input w-full rounded-xl p-2" value={getSessionSourceRequirements(draft)?.defaultMode??'standard'} disabled={busy} onChange={e=>{const value=e.target.value;setDraft(d=>({...d,sessionRequirements:value==='standard'?undefined:{...BOSS_ARENA_REQUIREMENTS,defaultMode:value==='mastery'?'mastery':'completion'}}));}}><option value="standard" disabled={isExactBossArena3dSource(draft)}>Normal or optional continuous</option><option value="completion">Continuous required · Default Completion</option><option value="mastery">Continuous required · Default Mastery</option></select><span className="text-xs text-slate-500">Choose continuous required only when the game needs immediate checking and continuous progression.</span></label></div>
      <div className="flex flex-wrap gap-2">{repo&&<><button type="button" className={primary} disabled={busy||!draft.name.trim()} onClick={()=>void save()}>Save Session Module</button><button type="button" className={secondary} disabled={busy||dirty||!draft.projectId} onClick={()=>void install()}>{draft.installed?'Uninstall Session Module':'Install Session Module'}</button></>}<span className="text-xs self-center">{dirty?'Unsaved changes':draft.projectId?'Saved project':'New project'}</span></div></>}
    </header>}
    {status&&<p role="status">{status}</p>}{error&&<p role="alert">{error}</p>}
    {(library||step==='framework')&&<section className="holo-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3" aria-label="Session game starter">
      <div className="min-w-0 space-y-1"><h2 className="font-semibold">Boss Arena 3D</h2><p className="text-sm text-slate-600 dark:text-slate-300">A procedural 3D fantasy study encounter for all seven item types. Requires WebGL 2, immediate checking and continuous progression. No separate downloads.</p></div>
      <button type="button" className={secondary} disabled={busy} onClick={createBossArena}>Use Boss Arena 3D Starter</button>
    </section>}
    {library?<GameModuleLibrary policy={libraryPolicy} sessionLibrary modules={catalog} customModulesCount={catalog.length} installationBusy={busy} onImportRunnableApp={importApp} onToggleInstall={toggleLibraryInstall} onDownloadApp={downloadApp} onEditInIde={open} onRequestDelete={mod=>requestDelete(mod)} onRequestDeleteCode={mod=>requestDelete(mod,true)} onStartNewGame={create}/>:<fieldset disabled={busy} className="min-w-0 space-y-4">
    {sharedWorkspace&&<GameSetupStepper ideStep={step} framework={draft.framework} frameworkLabel={sessionPolicy.frameworks.find(f=>f.id===draft.framework)?.name} supportedTypes={draft.supportedTypes} filesCount={draft.files.length} onSelectStep={setStep}/>}
    {step==='framework'?<div className="holo-card rounded-2xl p-4 space-y-4"><h2 className="font-semibold">Select Web Framework</h2><p className="text-sm">Choose a verified persistent session runtime. Each framework retains gameplay across the entire study session.</p><GameFrameworkPicker frameworks={sessionPolicy.frameworks} framework={draft.framework} onSelectFramework={selectFramework}/><button type="button" className={primary} onClick={()=>setStep('types')}>Next: Select Study Item Support</button></div>:step==='types'?<div className="holo-card rounded-2xl p-4 space-y-4"><h2 className="font-semibold">Select Study Item Support</h2><p className="text-sm">{sessionPolicy.step2Subtitle}</p><button type="button" className={secondary} onClick={()=>setStep('framework')}>Back to Framework</button><StudyItemSupportPicker selectedTypes={draft.supportedTypes} onSelectType={toggle}/><button type="button" className={primary} onClick={()=>setStep('code')}>Next: Code &amp; Live Test</button></div>:
      <><div className="flex gap-2 flex-wrap"><button type="button" className={secondary} onClick={()=>setStep('types')}>Study Item Support ({draft.supportedTypes.length})</button><button type="button" className={secondary} onClick={regenerate}>Reset Session Starter</button><button type="button" className={secondary} onClick={()=>setQuickOpen(true)}>Quick Open</button><button type="button" className={secondary} onClick={()=>setShortcuts(true)}>Keyboard Shortcuts</button></div>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(220px,1fr)_minmax(0,2fr)] xl:grid-cols-[minmax(220px,1fr)_minmax(0,2fr)_minmax(0,2fr)] gap-4">
        <FileExplorer projectName={draft.name} files={draft.files} explicitFolders={folders} activeFilePath={active} entryFilePath={draft.entryFile} dirtyPaths={dirtyPaths} diagnostics={diagnostics} customModules={catalog.filter(m=>!m.is_compiled_app)} editingModuleId={draft.projectId} sidebarTab={sidebar} searchFocusTick={searchFocus} onChangeSidebarTab={setSidebar} onSelectFile={openFile} acceptsEntry={path=>isSessionEntryPath(draft.framework,path)} fileExtensionsLabel={draft.framework==='react'?'.js, .jsx, .css, .json':'.js, .css, .json'} strictTextImport beginFileImport={beginFileImport} onImportDroppedEntries={entries=>{mutate({kind:'import',entries});}} onCreateFile={path=>mutate({kind:'create',path})} onDuplicateFile={path=>mutate({kind:'duplicate',path})} onRenameFile={(path,next)=>mutate({kind:'rename',path,next})} onDeleteFile={path=>{mutate({kind:'delete',path});}} onCreateFolder={path=>mutate({kind:'createFolder',path})} onRenameFolder={(path,next)=>mutate({kind:'renameFolder',path,next})} onDeleteFolder={path=>mutate({kind:'deleteFolder',path})} onSetEntryFile={path=>{mutate({kind:'entry',path});}} onLoadModule={open} onStartNewModule={create}/>
        <div className="min-w-0 space-y-2"><CodeEditorPane jumpToLineRequest={jump} openTabs={tabs} activeFile={current} totalFilesCount={draft.files.length} entryFilePath={draft.entryFile} dirtyPaths={dirtyPaths} diagnostics={diagnostics} onSelectTab={openFile} onCloseTab={closeTab} onCloseOtherTabs={path=>{setTabs([path]);setActive(path);}} onChangeContent={change} onSetEntryFile={path=>{mutate({kind:'entry',path});}} onResetProject={regenerate} onSaveModule={()=>{if(repo)void save();}} onRunStage={()=>setRun(v=>v+1)}/></div>
        <SessionLiveTest runRequest={run} onRunStart={()=>setConsoleEntries([])} onConsole={appendConsole} source={{framework:draft.framework,sourceCode:'',files:draft.files,entryFile:draft.entryFile}} supportedTypes={draft.supportedTypes} sessionRequirements={draft.sessionRequirements} moduleName={draft.name||'Session preview'}/>
      </div><IdeConsolePanel activeTab={panel} diagnostics={diagnostics} consoleEntries={consoleEntries} onChangeTab={setPanel} onSelectProblemFile={(path,line)=>{if(draft.files.some(f=>f.path===path))openFile(path,line);}} onClearConsole={()=>setConsoleEntries([])}/></>}
    </fieldset>}
    <IdeQuickOpenModal open={!library&&step==='code'&&quickOpen} files={draft.files} entryFilePath={draft.entryFile} dirtyPaths={dirtyPaths} onSelectFile={openFile} onClose={()=>setQuickOpen(false)}/>
    <IdeShortcutsModal open={!library&&step==='code'&&shortcuts} onClose={()=>setShortcuts(false)}/>
    {guideOpen&&<AiPromptGuideModal open initialFramework={draft.framework} initialSupportedType={draft.supportedTypes[0]} initialSupportedTypes={draft.supportedTypes} integrationType="study_session" onClose={()=>setGuideOpen(false)}/>}
    <ConfirmDialog open={deleteTarget!==null} title={deleteTarget?.retainRunnable?'Delete Code & Keep App?':'Delete session game?'} description={deleteTarget?.retainRunnable?'Permanently remove editable source after the saved session game is compiled and validated. The same game, supported types and installation state are retained. Compilation does not guarantee gameplay; test first and keep an editable library backup if you may need to edit again.':'This removes the saved game. Study history remains unchanged.'} confirmLabel={deleteTarget?.retainRunnable?'Delete Code & Keep App':'Delete Game'} destructive onConfirm={deleteProject} onCancel={()=>setDeleteTarget(null)}/>
    <ConfirmDialog open={pending!==null} title={pending?.title??''} description={pending?.description??''} confirmLabel="Discard and Continue" destructive onConfirm={()=>{const action=pending?.action;setPending(null);action?.();}} onCancel={()=>setPending(null)}/>
  </section>;
}
