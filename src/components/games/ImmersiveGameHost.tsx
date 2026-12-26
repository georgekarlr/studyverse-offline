import {useGamePerformance} from './GamePerformance';
import type {OpenedRunnablePackage} from '../../marketplace/runnablePackage';
import { RecoverySaveNotice } from '../player/RecoverySaveNotice';
import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,CheckCircle2,HelpCircle,Maximize2,Menu,RotateCcw,XCircle} from 'lucide-react';
import {normalizeGameAnswer} from '../../engine/localHtmlModuleSdk';
import {evaluateStudyItem} from '../../engine/evaluator';
import {formatRemainingTime,projectAnswerFeedback} from '../../engine/studySessionHelpers';
import type {AnswerCheckMode,CanonicalStudyItem,EvaluationResult,GameModuleRecord,LearnerAnswer} from '../../types/study';
import {CustomIdeGameRunner} from './GeneralModuleGames';
import {FloatingGameMenu} from './FloatingGameMenu';
import {useImmersivePresentation} from './useImmersivePresentation';
import {
  presentPlayerRuntimeFailure,
  type RuntimeDiagnosticsSnapshot,
} from '../../engine/runtime/graphicsDiagnostics';

import type {AssetByteSource} from '../../engine/runtime/assets/scopedAssetBroker';

interface Props {
  illustration?: React.ReactNode;
  item:CanonicalStudyItem; module:GameModuleRecord; checkMode:AnswerCheckMode; showCorrectAnswer?:boolean;
  nativeWebGlPreview?: import('../../engine/runtime/nativeWebGlPreview').NativeWebGlPreviewAssets;
  assetSource?: AssetByteSource;
  preparedPackage?:OpenedRunnablePackage;
  initialAnswer?:LearnerAnswer; savedResult:EvaluationResult|null;
  index:number; total:number; answeredCount:number; remainingSeconds?:number;
  onEvaluated:(result:EvaluationResult,answer:LearnerAnswer)=>void;
  onRetry:()=>void; onPrevious:()=>void; onNext:()=>void; onFinish:()=>void;
  onFallback:()=>void; onExit:()=>void;
  recoveryError?:string|null; onRetryRecovery?:()=>void;
}
type Overlay='answer'|'menu'|'error'|null;

// Host navigation and display props remain live; only attempt launch inputs are fixed.
function captureLaunch(p:Props){
  return {item:p.item,module:p.module,nativeWebGlPreview:p.nativeWebGlPreview,assetSource:p.preparedPackage?.assetSource??p.assetSource,preparedPackage:p.preparedPackage,checkMode:p.checkMode};
}

export function ImmersiveGameHost(p:Props){
  const [launch,setLaunch]=useState(()=>captureLaunch(p));
  const deferred=launch.checkMode==='review_at_end';
  const last=p.index===p.total-1;
  const [result,setResult]=useState<EvaluationResult|null>(p.savedResult);
  const [overlay,setOverlay]=useState<Overlay>(()=>p.savedResult||(deferred&&p.initialAnswer)?'answer':null);
  const [error,setError]=useState('');
  const [attempt,setAttempt]=useState(0);
  const [diagnostics,setDiagnostics]=useState<RuntimeDiagnosticsSnapshot|null>(null);
  const accepted=useRef(Boolean(p.savedResult||(deferred&&p.initialAnswer)));
  const {root:host,nativeFullscreen,fullscreenSupported,fullscreenNotice,toggleFullscreen}=useImmersivePresentation();
  const gamePerformance=useGamePerformance(host, overlay!=='error', {snapshot:diagnostics}, launch.module.id);
  useEffect(()=>{
    if (overlay==='menu') gamePerformance.refresh();
  },[overlay]);
  const dialog=useRef<HTMLDivElement>(null);
  const previousFocus=useRef<HTMLElement|null>(null);
  const hint='hint' in launch.item.content?launch.item.content.hint:undefined;
  const [showHint,setShowHint]=useState(false);
  const blocked=accepted.current||overlay==='error';

  useEffect(()=>{
    if(!overlay)return;
    previousFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    dialog.current?.focus({preventScroll:true});
    const key=(event:KeyboardEvent)=>{
      if(event.key==='Tab'){
        const nodes=Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), select:not(:disabled), input:not(:disabled), [href], [tabindex="0"]')||[]);
        if(!nodes.length){event.preventDefault();return;}
        const first=nodes[0],lastNode=nodes[nodes.length-1],active=document.activeElement;
        if(event.shiftKey&&(active===first||active===dialog.current)){event.preventDefault();lastNode.focus();}
        else if(!event.shiftKey&&(active===lastNode||active===dialog.current)){event.preventDefault();first.focus();}
      }
      if(event.key==='Escape'&&overlay==='menu'){event.preventDefault();setOverlay(accepted.current?'answer':null);}
    };
    window.addEventListener('keydown',key);
    return()=>{window.removeEventListener('keydown',key);if(previousFocus.current?.isConnected)previousFocus.current.focus({preventScroll:true});};
  },[overlay]);
  function submit(answer:LearnerAnswer){
    if(accepted.current||overlay==='error')return;
    let evaluated:EvaluationResult;
    try{
      // Validate the offered choice, not only a truthy identifier from untrusted code.
      const item=launch.item;
      answer=normalizeGameAnswer(item,answer);
      evaluated=evaluateStudyItem(item,answer);
      if(!evaluated.valid)throw new Error(deferred?'Complete your answer before continuing.':evaluated.feedback);
    }catch(e){setError(deferred?'The game returned an incomplete or invalid response. Restart or use Study Standard.':e instanceof Error?e.message:'The game returned an invalid answer.');setOverlay('error');return;}
    accepted.current=true; // Synchronous gate against repeated sandbox messages.
    p.onEvaluated(evaluated,answer);
    if(!deferred)setResult(evaluated);
    setOverlay('answer');
  }
  function restart(){
    // A fresh sandbox instance is necessary for games whose SDK only submits once.
    accepted.current=false;setResult(null);setError('');setShowHint(false);setOverlay(null);setDiagnostics(null);setLaunch(captureLaunch(p));setAttempt(a=>a+1);
    if(!deferred)p.onRetry();
  }
  function advance(){last?p.onFinish():p.onNext();}
  const button='min-h-11 w-full rounded-xl px-4 py-2.5 text-sm font-semibold flex items-center justify-center gap-2';
  const secondary=button+' border border-white/20 bg-white/10 text-white';
  const primary=button+' bg-indigo-600 text-white';
  return <div ref={host} className="immersive-game-host" aria-label={launch.module.name+' immersive game'}>
    <div className="immersive-game-stage" inert={overlay!==null} aria-hidden={overlay!==null||undefined}>
      <CustomIdeGameRunner key={attempt} {...launch} purpose="practice" immersive disabled={blocked}
        onSubmit={submit} onExitToStandard={p.onFallback} onDiagnosticsChange={setDiagnostics}
        onRuntimeError={message=>{const safe=presentPlayerRuntimeFailure({rawMessage:message});setError(safe.message);setOverlay(current=>current==='answer'?current:'error');}}/>
    </div>
    {overlay===null&&p.onRetryRecovery&&<RecoverySaveNotice message={p.recoveryError??null} onRetry={p.onRetryRecovery} immersive/>}
    {overlay===null&&diagnostics?.launchPhase==='restoring_graphics'&&<p role="status" aria-live="polite" className="session-immersive-loading">Restoring graphics…</p>}
    {overlay===null&&gamePerformance.overlay}
    {overlay===null&&<FloatingGameMenu settings={gamePerformance.settings} label="Study session menu" description={`Item ${p.index+1} of ${p.total}. ${p.answeredCount} answered${p.remainingSeconds!==undefined?'. Time remaining '+formatRemainingTime(p.remainingSeconds):''}`} itemNumber={p.index+1} total={p.total} remainingSeconds={p.remainingSeconds} onOpen={()=>setOverlay('menu')}/>}
    {overlay!==null&&<div className="immersive-game-scrim">
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={overlay==='answer'?(deferred?'Continue studying':'Answer feedback'):overlay==='menu'?'Study session menu':'Game problem'} className="immersive-game-panel">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300"><span className="min-w-0 break-words">{p.module.name}</span><span className="tabular-nums">Item {p.index+1}/{p.total} · {p.answeredCount} answered{p.remainingSeconds!==undefined?' · '+formatRemainingTime(p.remainingSeconds):''}</span></div>
        {p.onRetryRecovery&&<RecoverySaveNotice message={p.recoveryError??null} onRetry={p.onRetryRecovery}/>}
        {overlay==='answer'&&<>
          {deferred?<h2 className="text-xl font-bold">Continue studying</h2>:result&&<>
            <div className="flex items-center gap-3">
              {result.isCorrect?<CheckCircle2 className="h-8 w-8 shrink-0 text-emerald-400"/>:<XCircle className="h-8 w-8 shrink-0 text-rose-400"/>}
              <h2 className="text-xl font-bold">{result.isCompletionOnly?'Reviewed':result.isCorrect?'Correct!':result.score>0?'Partial credit ('+Math.round(result.score*100)+'%)':'Incorrect'}</h2>
            </div>
            <p className="text-sm break-words">{projectAnswerFeedback(result,p.showCorrectAnswer).feedback}</p>
            {p.showCorrectAnswer!==false&&!result.isCompletionOnly&&<p className="text-sm break-words"><strong>Expected answer: </strong>{result.correctAnswerDisplay}</p>}
            {p.showCorrectAnswer!==false&&result.explanation&&<p className="text-sm break-words"><strong>Explanation: </strong>{result.explanation}</p>}
          </>}
          <button type="button" className={primary} onClick={advance}>{last?(deferred?'Finish & Review':'View Results'):'Next Item'}<ArrowRight size={17}/></button>
          {(deferred||Boolean(result&&!result.isCorrect&&!result.isCompletionOnly))&&<button type="button" className={secondary} onClick={restart}><RotateCcw size={17}/>{deferred?'Change Answer':'Retry Question'}</button>}
          <button type="button" className={secondary} onClick={()=>setOverlay('menu')}><Menu size={17}/>Session Menu</button>
        </>}
        {overlay==='menu'&&<>
          <h2 className="text-xl font-bold">Session Menu</h2>
          {p.illustration}
          <button type="button" className={primary} onClick={()=>setOverlay(accepted.current?'answer':null)}>{accepted.current?'Return to response':'Resume Game'}</button>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={secondary+' disabled:opacity-40'} disabled={p.index===0} onClick={p.onPrevious}><ArrowLeft size={17}/>Previous</button>
            <button type="button" className={secondary+' disabled:opacity-40'} disabled={last} onClick={p.onNext}>Next Item<ArrowRight size={17}/></button>
          </div>
          {hint&&<><button type="button" className={secondary} onClick={()=>setShowHint(v=>!v)}><HelpCircle size={17}/>{showHint?'Hide Hint':'Reveal Hint'}</button>{showHint&&<p className="break-words text-sm">{hint}</p>}</>}
          {gamePerformance.controls}
          {fullscreenSupported&&<button type="button" className={secondary} onClick={()=>void toggleFullscreen()}><Maximize2 size={17}/>{nativeFullscreen?'Exit device fullscreen':'Device fullscreen'}</button>}
          {fullscreenNotice&&<p role="status" className="text-xs">{fullscreenNotice}</p>}
          <button type="button" className={secondary} onClick={p.onFallback}>Switch to Study Standard</button>
          <button type="button" className={secondary} onClick={p.onFinish}>{deferred?'Finish & Review':'View Results'}</button>
          <button type="button" className={secondary} onClick={()=>{if(window.confirm('End the session without finishing the review?'))p.onExit();}}>End Session</button>
        </>}
        {overlay==='error'&&<>
          <h2 className="text-xl font-bold">Game could not continue</h2><p role="alert" className="text-sm break-words">{error}</p>
          <button type="button" className={primary} onClick={restart}><RotateCcw size={17}/>Restart Game</button>
          <button type="button" className={secondary} onClick={p.onFallback}>Switch to Study Standard</button>
          <button type="button" className={secondary} onClick={()=>setOverlay('menu')}>Session Menu</button>
        </>}
      </div>
    </div>}
  </div>;
}
