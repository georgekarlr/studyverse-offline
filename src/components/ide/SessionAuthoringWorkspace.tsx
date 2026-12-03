import React,{useMemo,useState} from 'react';
import {StudyItemSupportPicker} from './StudyItemSupportPicker';
import {CodeEditorPane} from './CodeEditorPane';
import {SessionLiveTest} from './SessionLiveTest';
import {ConfirmDialog} from '../ui/ConfirmDialog';
import {createSessionStarter,validateSessionSupportedTypes} from '../../engine/runtime/sessionAuthoring';
import {validateProjectFiles} from '../../engine/multiFileBundler';
import type {StudyItemType,GameModuleFile} from '../../types/study';

/** Internal shared-editor composition. No save/install/public route yet. */
export function SessionAuthoringWorkspace(){
  const [types,setTypes]=useState<StudyItemType[]>(['multiple_choice']);
  const [project,setProject]=useState(()=>createSessionStarter(types));
  const [active,setActive]=useState(project.entryFile);
  const [tabs,setTabs]=useState(()=>project.files.map(f=>f.path));
  const [step,setStep]=useState<'types'|'code'>('types');
  const [reset,setReset]=useState(false);
  const [run,setRun]=useState(0);
  const [status,setStatus]=useState('');
  const [baseline,setBaseline]=useState(()=>JSON.stringify(project));
  const dirty=JSON.stringify(project)!==baseline;
  const diagnostics=useMemo(()=>validateProjectFiles('vanilla',project.files,project.entryFile,true,true),[project]);
  function regenerate(){
    const next=createSessionStarter(types);setProject(next);setBaseline(JSON.stringify(next));setActive(next.entryFile);setTabs(next.files.map(f=>f.path));setReset(false);setRun(v=>v+1);
  }
  function toggle(type:StudyItemType){
    setTypes(prev=>prev.includes(type)?prev.length===1?prev:prev.filter(t=>t!==type):validateSessionSupportedTypes([...prev,type]));
  }
  function change(path:string,content:string){setProject(p=>({...p,files:p.files.map(f=>f.path===path?{...f,content}:f)}));}
  function closeTab(path:string){const next=tabs.filter(t=>t!==path);setTabs(next);if(active===path)setActive(next[0]??'');}
  function openFile(path:string){setTabs(prev=>prev.includes(path)?prev:[...prev,path]);setActive(path);}
  const current:GameModuleFile|null=project.files.find(f=>f.path===active)??null;
  return <section className="space-y-4">
    <header className="holo-card rounded-2xl p-4"><h1 className="text-lg font-bold">Study Session Games</h1><p className="text-sm">Vanilla JavaScript · internal authoring preview</p></header>
    {step==='types'?<div className="holo-card rounded-2xl p-4 space-y-4"><h2 className="font-semibold">Select Study Item Support</h2><p className="text-sm">Choose one or more active types.</p><StudyItemSupportPicker selectedTypes={types} onSelectType={toggle}/><button type="button" className="holo-btn-primary rounded-xl p-3" onClick={()=>{setStep('code');}}>Next: Code &amp; Live Test</button></div>:
      <><div className="flex gap-2 flex-wrap"><button type="button" className="holo-btn-secondary rounded-xl p-2" onClick={()=>setStep('types')}>Study Item Support ({types.length})</button><button type="button" className="holo-btn-secondary rounded-xl p-2" onClick={()=>dirty?setReset(true):regenerate()}>Reset Session Starter</button></div>
      {status&&<p role="status">{status}</p>}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="min-w-0 space-y-2"><div className="flex flex-wrap gap-2" aria-label="Project files">{project.files.map(f=><button type="button" key={f.path} className="holo-btn-secondary rounded-lg px-2 py-1 text-xs" onClick={()=>openFile(f.path)}>{f.path}</button>)}</div><CodeEditorPane openTabs={tabs} activeFile={current} totalFilesCount={project.files.length} entryFilePath={project.entryFile} dirtyPaths={dirty?new Set(project.files.map(f=>f.path)):new Set()} diagnostics={diagnostics} onSelectTab={openFile} onCloseTab={closeTab} onCloseOtherTabs={path=>{setTabs([path]);setActive(path);}} onChangeContent={change} onSetEntryFile={path=>{if(path.endsWith('.js'))setProject(p=>({...p,entryFile:path}));}} onResetProject={()=>dirty?setReset(true):regenerate()} onSaveModule={()=>setStatus('Session project saving is not enabled yet.')} onRunStage={()=>setRun(v=>v+1)}/></div>
        <SessionLiveTest key={run} source={{framework:'vanilla',sourceCode:'',files:project.files,entryFile:project.entryFile}} supportedTypes={types} moduleName="Session preview"/>
      </div></>}
    <ConfirmDialog open={reset} title="Reset session starter?" description="Replace edited source with the session starter." confirmLabel="Reset Starter" destructive onConfirm={regenerate} onCancel={()=>setReset(false)}/>
  </section>;
}
