import React,{useEffect,useMemo,useRef,useState} from 'react';
import {getSessionSourceRequirements} from '../../engine/runtime/sessionProjectRequirements';
import {resolveSessionSelection,type SessionProgression,type SessionRequirements} from '../../engine/runtime/sessionRequirements';
import {createSessionSampleQueue} from '../../engine/runtime/sessionAuthoring';
import {mountSessionSandbox,type MountedSessionSandbox} from '../../engine/runtime/sessionSandbox';
import {prepareLocalEngineSource,type LocalEngineSourceProject} from '../../engine/runtime/localEngineProject';
import type {PublicSessionState,SessionCompletion} from '../../engine/runtime/sessionController';
import type {AnswerCheckMode,StudyItemType} from '../../types/study';
import {summarizeSessionAttempts} from '../../engine/studySessionHelpers';
import type {RuntimeConsoleLevel} from '../../engine/runtime/runtimeTypes';
import {LiveTestViewportControls,resolveLiveTestSize} from './LiveTestViewportControls';
import {useImmersivePresentation} from '../games/useImmersivePresentation';
import type {GameDevicePreset} from '../games/gameViewport';
import {AppWindow,Maximize2,Minimize2,PanelRight} from 'lucide-react';

interface Props{source:LocalEngineSourceProject;supportedTypes:readonly StudyItemType[];sessionRequirements?:SessionRequirements;moduleName:string;runRequest?:number;onRunStart?:()=>void;onConsole?:(level:RuntimeConsoleLevel,text:string)=>void}
const secondary='holo-btn-secondary rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50';
/** Disposable sample-only Live Test; no repository or account access. */
export function SessionLiveTest(props:Props){
  const latest=useRef(props);latest.current=props;
  const host=useRef<HTMLDivElement>(null),runtime=useRef<MountedSessionSandbox|null>(null),disposing=useRef<Promise<void>>(Promise.resolve());
  const [preferredCheckMode,setMode]=useState<AnswerCheckMode>('review_at_end'),[run,setRun]=useState(0);
  const [preferredProgression,setEncounter]=useState<SessionProgression>('standard');
  const requirements=useMemo(()=>getSessionSourceRequirements({...props.source,sessionRequirements:props.sessionRequirements}),[props.source.framework,props.source.entryFile,props.source.files,props.sessionRequirements]);
  const {checkMode:mode,progression:encounter}=resolveSessionSelection(requirements,{checkMode:preferredCheckMode,progression:preferredProgression});
  const [preset,setPreset]=useState<GameDevicePreset>('full'),[customSize,setCustomSize]=useState({width:390,height:844});
  const [display,setDisplay]=useState<'docked'|'window'|'fullscreen'>('docked'),[minimized,setMinimized]=useState(false);
  const stageSize=resolveLiveTestSize(preset,customSize);
  const {root:panelRef,nativeFullscreen,fullscreenSupported,fullscreenNotice,toggleFullscreen}=useImmersivePresentation<HTMLElement>(display==='fullscreen');
  function dock(){setDisplay('docked');setMinimized(false);}
  function show(next:'window'|'fullscreen'){setDisplay(next);setMinimized(false);}
  useEffect(()=>{
    if(display==='docked')return;
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&!event.defaultPrevented&&!document.querySelector('dialog[open], [aria-modal="true"]')){event.preventDefault();dock();}};
    window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape);
  },[display]);
  const [state,setState]=useState<PublicSessionState|null>(null),[active,setActive]=useState(false);
  const [error,setError]=useState(''),[done,setDone]=useState<SessionCompletion|null>(null);
  const [request,setRequest]=useState<'finish_requested'|'exit_requested'|null>(null);
  const [runKey,setRunKey]=useState('');
  const key=JSON.stringify([props.source,props.supportedTypes,props.moduleName,props.sessionRequirements]);
  useEffect(()=>{
    let cancelled=false;setState(null);setActive(false);setError('');setDone(null);setRequest(null);
    const {source,supportedTypes,moduleName,sessionRequirements}=latest.current;
    const snapshot=structuredClone({source,supportedTypes,moduleName,sessionRequirements});
    latest.current.onRunStart?.();
    function fail(message:string){if(!cancelled){setActive(false);setError(message);setRequest(null);latest.current.onConsole?.('error',message);}}
    setRunKey(JSON.stringify([snapshot.source,snapshot.supportedTypes,snapshot.moduleName,snapshot.sessionRequirements]));
    async function start(){
      try{
        const [queue,bundles]=await Promise.all([Promise.resolve(createSessionSampleQueue(snapshot.supportedTypes)),prepareLocalEngineSource(snapshot.source),disposing.current]);
        if(cancelled||!host.current)return;
        runtime.current=mountSessionSandbox(host.current,{source:{...snapshot.source,...bundles},session:{queue,supportedTypes:snapshot.supportedTypes,moduleName:snapshot.moduleName,checkMode:mode,encounterMode:encounter==='standard'?undefined:encounter,repeatIncorrect:encounter==='completion'},onStarted:()=>{if(!cancelled)setActive(true);},onState:s=>{if(!cancelled)setState(s);},onRequest:k=>{if(!cancelled)setRequest(k);},onComplete:r=>{if(!cancelled){setActive(false);setDone(r);setRequest(null);}},onConsole:latest.current.onConsole?(level,text)=>{if(!cancelled)latest.current.onConsole?.(level,text);}:undefined,onError:fail});
      }catch(e){fail(e instanceof Error?e.message:'Preview failed.');}
    }
    void start();
    return()=>{
      cancelled=true;
      const prior=runtime.current;runtime.current=null;
      if(prior)disposing.current=disposing.current.then(()=>prior.dispose()).catch(()=>undefined);
    };
  },[run,mode,encounter,props.runRequest]);
  useEffect(()=>{if(active)runtime.current?.setPaused(Boolean(request)||minimized);},[active,request,minimized]);
  const summary=done?summarizeSessionAttempts(done.attempts):null;
  // The host and iframe always stay at the same DOM position. In particular,
  // do not portal or reparent a running iframe when changing display mode.
  const panelClass=display==='docked'?'holo-card min-w-0 rounded-2xl p-4 space-y-3':display==='fullscreen'?'holo-canvas persistent-preview-expanded fixed inset-0 z-40':'holo-modal fixed right-3 bottom-3 z-40 w-[min(680px,calc(100vw-24px))] max-h-[calc(100dvh-24px)] overflow-auto rounded-2xl p-4 space-y-3';
  return <div className="min-w-0" data-session-preview-display={display}>
    {display!=='docked'&&<div className="holo-card rounded-2xl p-3 text-xs">Session preview is open in {display==='fullscreen'?'expanded view':'a floating panel'}. <button type="button" className={secondary} onClick={dock}>Dock preview</button></div>}
    <aside ref={panelRef} aria-label="Session Live Test" className={panelClass}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Session Live Test</h2><div className="flex flex-wrap gap-1">
      {display!=='window'&&<button type="button" className={secondary} aria-label="Open Session Live Test in Second Window" onClick={()=>show('window')}><AppWindow size={16} aria-hidden="true"/> Window</button>}
      {display!=='fullscreen'&&<button type="button" className={secondary} aria-label="Full Screen Session Live Test" onClick={()=>show('fullscreen')}><Maximize2 size={16} aria-hidden="true"/> Expand</button>}
{display==='fullscreen'&&fullscreenSupported&&<button type="button" className={secondary} aria-label={nativeFullscreen?'Exit Session device fullscreen':'Session device fullscreen'} onClick={()=>void toggleFullscreen()}>{nativeFullscreen?'Exit device fullscreen':'Device fullscreen'}</button>}
      {display!=='docked'&&<button type="button" className={secondary} aria-label="Dock Session Live Test" onClick={dock}><PanelRight size={16} aria-hidden="true"/> Dock</button>}
      {display==='window'&&<button type="button" className={secondary} aria-label={minimized?'Restore Session Live Test':'Minimize Session Live Test'} onClick={()=>setMinimized(v=>!v)}>{minimized?'Restore':<><Minimize2 size={16} aria-hidden="true"/> Minimize</>}</button>}
    </div></div>
    <div hidden={minimized} className="persistent-preview-body space-y-3">
          <div className="persistent-preview-tools space-y-3" role="region" aria-label="Session preview controls" tabIndex={0}>
    <p className="text-xs text-slate-500 dark:text-slate-400">Disposable sample session. No study history is saved.</p>
    <div className="flex flex-wrap gap-2">
      <label className="text-xs">Answer checking <select className="holo-input rounded-lg p-2" value={mode} onChange={e=>setMode(e.target.value as AnswerCheckMode)}><option value="review_at_end" disabled={encounter!=='standard'}>Review at End</option><option value="after_answering">After Answering</option></select></label>
      <label className="text-xs">Progression <select className="holo-input rounded-lg p-2" value={encounter} onChange={e=>setEncounter(e.target.value as typeof encounter)}><option value="standard" disabled={Boolean(requirements)}>Normal</option><option value="completion">Continuous Completion</option><option value="mastery">Continuous Mastery</option></select></label>
      <button type="button" className={secondary} onClick={()=>setRun(v=>v+1)}>Run Session</button>
    </div>
    {requirements&&<p className="text-xs">This game requires immediate checking and Continuous Completion or Mastery.</p>}
    <LiveTestViewportControls id="session-device-viewport" preset={preset} customSize={customSize} onPreset={setPreset} onCustomSize={setCustomSize} onRotate={()=>{if(stageSize){setCustomSize({width:stageSize.height,height:stageSize.width});setPreset('custom');}}}/>
    {stageSize&&<p className="text-xs text-slate-500 dark:text-slate-400">{stageSize.width} × {stageSize.height} CSS pixels · Scroll to view oversized previews.</p>}
    {runKey!==key&&<p role="status" className="text-xs">Draft changed. Run Session to test the current source.</p>}
    {state&&!done&&<p className="text-xs">Item {state.index+1} of {state.total} · {state.answeredCount} answered</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className={secondary} disabled={!active||!state||Boolean(state.encounter)||state.index===0} onClick={()=>runtime.current?.navigate((state?.index??0)-1)}>Previous</button>
      <button type="button" className={secondary} disabled={!active||!state||Boolean(state.encounter)||state.index>=state.total-1} onClick={()=>runtime.current?.navigate((state?.index??0)+1)}>Next</button>
      <button type="button" className={secondary} disabled={!active||!state?.answer||Boolean(state.encounter)||state.editing} onClick={()=>runtime.current?.reopenAnswer()}>{mode==='review_at_end'?'Edit Answer':'Retry Item'}</button>
      <button type="button" className={secondary} disabled={!active} onClick={()=>setRequest('finish_requested')}>Finish Preview</button>
    </div>
    {request&&<div className="holo-card rounded-xl p-3 space-y-2"><p>{request==='finish_requested'?'Review sample results?':'Exit sample session?'}</p><button type="button" className={secondary} onClick={()=>setRequest(null)}>Cancel</button> <button type="button" className={secondary} onClick={()=>{if(request==='finish_requested')runtime.current?.finish();else{void runtime.current?.dispose();setActive(false);setRequest(null);}}}>Confirm</button></div>}
          </div>
    <div hidden={Boolean(done||error)} className="persistent-preview-stage min-w-0 max-w-full overflow-auto rounded-xl border border-slate-200/70 dark:border-slate-800/80" data-size={stageSize?'device':'available'}>
      <div ref={host} aria-label="Session game viewport" style={stageSize?{width:stageSize.width,height:stageSize.height,flexShrink:0}:{width:'100%',height:display==='fullscreen'?'100%':360}} className="overflow-hidden rounded-xl bg-[#0f172a]"/>
    </div>
    <div className="persistent-preview-status space-y-2">{fullscreenNotice&&display==='fullscreen'&&<p role="status" className="text-xs">{fullscreenNotice}</p>}
    {error&&<p role="alert">{error}</p>}
    {summary&&<p role="status">Preview complete · {summary.avgAccuracy}% graded accuracy · no records saved.</p>}
    </div></div></aside></div>;
}
