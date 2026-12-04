import React,{useEffect,useRef,useState} from 'react';
import {createSessionSampleQueue} from '../../engine/runtime/sessionAuthoring';
import {mountSessionSandbox,type MountedSessionSandbox} from '../../engine/runtime/sessionSandbox';
import {prepareLocalEngineSource,type LocalEngineSourceProject} from '../../engine/runtime/localEngineProject';
import type {PublicSessionState,SessionCompletion} from '../../engine/runtime/sessionController';
import type {AnswerCheckMode,StudyItemType} from '../../types/study';
import {summarizeSessionAttempts} from '../../engine/studySessionHelpers';
import type {RuntimeConsoleLevel} from '../../engine/runtime/runtimeTypes';

interface Props{source:LocalEngineSourceProject;supportedTypes:readonly StudyItemType[];moduleName:string;onRunStart?:()=>void;onConsole?:(level:RuntimeConsoleLevel,text:string)=>void}
const secondary='holo-btn-secondary rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50';
/** Disposable sample-only Live Test; no repository or account access. */
export function SessionLiveTest(props:Props){
  const latest=useRef(props);latest.current=props;
  const host=useRef<HTMLDivElement>(null),runtime=useRef<MountedSessionSandbox|null>(null);
  const [mode,setMode]=useState<AnswerCheckMode>('review_at_end'),[run,setRun]=useState(0);
  const [state,setState]=useState<PublicSessionState|null>(null),[active,setActive]=useState(false);
  const [error,setError]=useState(''),[done,setDone]=useState<SessionCompletion|null>(null);
  const [request,setRequest]=useState<'finish_requested'|'exit_requested'|null>(null);
  const [runKey,setRunKey]=useState('');
  const key=JSON.stringify([props.source,props.supportedTypes,props.moduleName]);
  useEffect(()=>{
    let cancelled=false;setState(null);setActive(false);setError('');setDone(null);setRequest(null);
    const {source,supportedTypes,moduleName}=latest.current;
    const snapshot=structuredClone({source,supportedTypes,moduleName});
    latest.current.onRunStart?.();
    function fail(message:string){if(!cancelled){setActive(false);setError(message);setRequest(null);latest.current.onConsole?.('error',message);}}
    setRunKey(JSON.stringify([snapshot.source,snapshot.supportedTypes,snapshot.moduleName]));
    async function start(){
      try{
        const queue=createSessionSampleQueue(snapshot.supportedTypes),bundles=await prepareLocalEngineSource(snapshot.source);
        if(cancelled||!host.current)return;
        runtime.current=mountSessionSandbox(host.current,{source:{...snapshot.source,...bundles},session:{queue,supportedTypes:snapshot.supportedTypes,moduleName:snapshot.moduleName,checkMode:mode},onStarted:()=>{if(!cancelled)setActive(true);},onState:s=>{if(!cancelled)setState(s);},onRequest:k=>{if(!cancelled)setRequest(k);},onComplete:r=>{if(!cancelled){setActive(false);setDone(r);setRequest(null);}},onConsole:latest.current.onConsole?(level,text)=>{if(!cancelled)latest.current.onConsole?.(level,text);}:undefined,onError:fail});
      }catch(e){fail(e instanceof Error?e.message:'Preview failed.');}
    }
    void start();return()=>{cancelled=true;void runtime.current?.dispose();runtime.current=null;};
  },[run,mode]);
  const summary=done?summarizeSessionAttempts(done.attempts):null;
  return <aside className="holo-card rounded-2xl p-4 space-y-3">
    <h2 className="font-semibold">Session Live Test</h2>
    <p className="text-xs text-slate-500 dark:text-slate-400">Disposable sample session. No study history is saved.</p>
    <div className="flex flex-wrap gap-2">
      <label className="text-xs">Answer checking <select className="holo-input rounded-lg p-2" value={mode} onChange={e=>setMode(e.target.value as AnswerCheckMode)}><option value="review_at_end">Review at End</option><option value="after_answering">After Answering</option></select></label>
      <button type="button" className={secondary} onClick={()=>setRun(v=>v+1)}>Run Session</button>
    </div>
    {runKey!==key&&<p role="status" className="text-xs">Draft changed. Run Session to test the current source.</p>}
    {state&&!done&&<p className="text-xs">Item {state.index+1} of {state.total} · {state.answeredCount} answered</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className={secondary} disabled={!active||!state||state.index===0} onClick={()=>runtime.current?.navigate((state?.index??0)-1)}>Previous</button>
      <button type="button" className={secondary} disabled={!active||!state||state.index>=state.total-1} onClick={()=>runtime.current?.navigate((state?.index??0)+1)}>Next</button>
      <button type="button" className={secondary} disabled={!active||!state?.answer||state.editing} onClick={()=>runtime.current?.reopenAnswer()}>{mode==='review_at_end'?'Edit Answer':'Retry Item'}</button>
      <button type="button" className={secondary} disabled={!active} onClick={()=>setRequest('finish_requested')}>Finish Preview</button>
    </div>
    {request&&<div className="holo-card rounded-xl p-3 space-y-2"><p>{request==='finish_requested'?'Review sample results?':'Exit sample session?'}</p><button type="button" className={secondary} onClick={()=>setRequest(null)}>Cancel</button> <button type="button" className={secondary} onClick={()=>{if(request==='finish_requested')runtime.current?.finish();else{void runtime.current?.dispose();setActive(false);setRequest(null);}}}>Confirm</button></div>}
    <div ref={host} hidden={Boolean(done||error)} className="min-h-[260px] rounded-xl overflow-hidden"/>
    {error&&<p role="alert">{error}</p>}
    {summary&&<p role="status">Preview complete · {summary.avgAccuracy}% graded accuracy · no records saved.</p>}
  </aside>;
}
