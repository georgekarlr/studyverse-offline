import React,{useEffect,useRef,useState} from 'react';
import {mountSessionSandbox,mountImportedSessionSandbox,type MountedSessionSandbox} from '../../engine/runtime/sessionSandbox';
import type {PreparedSessionSandboxOptions} from '../../engine/runtime/preparedSessionSandbox';
import {prepareLocalEngineSource} from '../../engine/runtime/localEngineProject';
import {sessionGameEligibility} from '../../engine/runtime/sessionEligibility';
import {prepareSessionAssetCandidate,assertSessionAssetCandidate} from '../../engine/runtime/sessionAssetPreparation';
import {SESSION_ASSET_LIMITS} from '../../engine/runtime/sessionAssetInspection.js';
import type {AssetBackupEntry} from '../../engine/runtime/assetBackupEntries';
import { sameProjectSaveToken } from '../../persistence/repository';
import {
  acquireLaunchAssetLease,
  releaseLaunchAssetLease,
} from '../../persistence/projectContent/casLeaseRegistry';
import { createRepositoryAssetByteSource } from '../../services/universalProjectAssetSource';
import type {PublicSessionState,SessionCompletion} from '../../engine/runtime/sessionController';
import {buildSessionQueue,buildIncorrectReviewQueue,formatRemainingTime} from '../../engine/studySessionHelpers';
import {buildSessionReviewPresentation} from '../../engine/sessionReviewModel';
import {createSessionCompletionRecorder} from '../../services/sessionCompletionRecorder';
import type {StudyRepository} from '../../persistence/repository';
import type {GameModuleRecord,PracticeLaunchConfig,StudyQueueItem} from '../../types/study';
import {ConfirmDialog} from '../ui/ConfirmDialog';
import {SESSION_DEFEAT_TITLE,SESSION_DEFEAT_MESSAGE} from '../../engine/runtime/sessionDefeatPresentation';
import {useImmersivePresentation} from '../games/useImmersivePresentation';
import {Menu,Maximize2} from 'lucide-react';
import {SessionResultsView} from './SessionResultsView';

interface Props{
  config:PracticeLaunchConfig;module:GameModuleRecord;repo:StudyRepository;
  onExit:()=>void;onSessionRecorded:()=>void;onRestartStandard:(queue?:StudyQueueItem[])=>void;
}
type Confirm='finish'|'exit'|'standard'|'defeat'|null;
type SaveStatus='idle'|'saving'|'saved'|'error';
const secondary='holo-btn-secondary rounded-xl px-4 py-2 text-sm font-medium disabled:opacity-50';
const primary='holo-btn-primary rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50';

/** One mount per review round; never keyed by current item or layout. */
export function SessionGamePracticeView(p:Props){
  const [round,setRound]=useState(1);
  const [config,setConfig]=useState(p.config);
  function nextReview(entries:StudyQueueItem[]){
    const original=new Map(config.queue.map(e=>[e.queueKey,e]));
    // Completion's moduleId is a grading label; retain original assignments and review order.
    const queue=entries.flatMap(e=>{const entry=original.get(e.queueKey);return entry?[entry]:[];});
    if(!queue.length)return;
    setConfig({...config,queue,shuffle:false});setRound(n=>n+1);
  }
  return <SessionGameRound key={round} {...p} config={config} round={round} onNextReview={nextReview} onRestartStandard={()=>p.onRestartStandard(config.queue)}/>;
}

function SessionGameRound(p:Props&{round:number;onNextReview:(entries:StudyQueueItem[])=>void}){
  const [launch]=useState(()=>({config:structuredClone(p.config),module:structuredClone(p.module),queue:buildSessionQueue(p.config.queue,p.config.shuffle)}));
  const host=useRef<HTMLDivElement>(null),mounted=useRef<MountedSessionSandbox|null>(null);
  const alive=useRef(false),callbacks=useRef(p);callbacks.current=p;
  const recorder=useRef<ReturnType<typeof createSessionCompletionRecorder>|null>(null);
  const startedAt=useRef(new Date().toISOString());
  const [state,setState]=useState<PublicSessionState|null>(null);
  const [active,setActive]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const [recovery,setRecovery]=useState<SessionCompletion|null>(null);
  const [completion,setCompletion]=useState<SessionCompletion|null>(null);
  const [confirm,setConfirm]=useState<Confirm>(null);
  const hasTerminalDefeat=()=>Boolean(mounted.current?.getState().encounter?.defeatPending);
  const defeatPending=!completion&&((active&&Boolean(state?.encounter?.defeatPending))||confirm==='defeat'||recovery?.reason==='defeat');
  const currentConfirm:Confirm=defeatPending?'defeat':confirm;
  const [saveStatus,setSaveStatus]=useState<SaveStatus>('idle');
  const [saveError,setSaveError]=useState('');
  const notified=useRef(false),saving=useRef(false);
  const immersive=!error&&!completion;
  const {root,nativeFullscreen,fullscreenSupported,fullscreenNotice,toggleFullscreen}=useImmersivePresentation(immersive);
  const menu=useRef<HTMLDialogElement>(null);
  const previousState=useRef<PublicSessionState|null>(null);
  const openMenu=()=>{if(currentConfirm||hasTerminalDefeat())return;const d=menu.current;if(d&&!d.open){mounted.current?.setPaused(true);d.showModal();}};
  const closeMenu=()=>{if(menu.current?.open)menu.current.close();};
  useEffect(()=>{if(currentConfirm)mounted.current?.setPaused(true);else if(!menu.current?.open)mounted.current?.setPaused(false);},[currentConfirm]);
  useEffect(()=>{
    const before=previousState.current;previousState.current=state;
    // Immediate grading stays visible after a new/replacement response.
    // Merely navigating to a previously answered item does not open a panel.
    if(!launch.config.encounterMode&&immersive&&!currentConfirm&&state?.feedback&&before?.index===state.index&&(!before.answer||before.editing)&&!state.editing)openMenu();
  },[state,immersive,currentConfirm]);
  useEffect(()=>{if(currentConfirm||!immersive)closeMenu();},[currentConfirm,immersive]);
  async function save(){
    if(!recorder.current||saving.current)return;
    saving.current=true;setSaveStatus('saving');setSaveError('');
    try{
      const saved=await recorder.current.save();
      if(alive.current){
        setSaveStatus('saved');
        if(saved&&!notified.current){notified.current=true;callbacks.current.onSessionRecorded();}
      }
    }catch(e){if(alive.current){setSaveStatus('error');setSaveError(e instanceof Error?e.message:'Unable to save study results.');}}
    finally{saving.current=false;}
  }
  function finish(result:SessionCompletion){
    if(!alive.current||recorder.current)return;
    recorder.current=createSessionCompletionRecorder(p.repo,result,launch.config.mode,startedAt.current);
    setCompletion(result);setActive(false);setConfirm(null);void save();
  }
  useEffect(()=>{
    let cancelled=false;alive.current=true;
    let activeLeaseId: string | null = null;
    const m=launch.module,config=launch.config;
    async function start(){
      try{
        const eligibility=sessionGameEligibility(m,launch.queue,config.layout,p.repo.listAssetBearingModuleIds(),{checkMode:config.checkMode,encounterMode:config.encounterMode??'standard'});
        if(!eligibility.ok)throw Error(eligibility.reason);
        const saved=p.repo.getSavedSessionProject(m.id);
        const expected=p.repo.getProjectAssetSaveToken(m.id);
        if(!saved||!expected||JSON.stringify(saved)!==JSON.stringify(m))throw Error('The saved session project changed. Reopen Practice Setup.');
        let assets:readonly AssetBackupEntry[]|undefined;
        if(!m.is_compiled_app&&expected.assetRevision){
          const loaded=await p.repo.readSavedProjectAssets(m.id,SESSION_ASSET_LIMITS.assets);
          if(!sameProjectSaveToken(loaded.token,expected)||!loaded.revision)throw Error('The saved session project changed. Reopen Practice Setup.');
          const candidate=await prepareSessionAssetCandidate(loaded.module,loaded.revision.assets,expected.assetRevision);
          assertSessionAssetCandidate(loaded.module,candidate,expected.assetRevision);
          assets=candidate.entries.map(item=>item.entry);
        }
        const source={framework:m.framework,files:m.files,entryFile:m.entry_file,sourceCode:m.source_code};
        // Compiled artifacts already contain their guest dependencies. Only
        // editable source may request a local engine bundle.
        const bundles=m.is_compiled_app?undefined:await prepareLocalEngineSource(source);
        if(cancelled||!host.current)return;
        const current=p.repo.getProjectAssetSaveToken(m.id);
        if(!sameProjectSaveToken(current,expected))throw Error('The saved session project changed while preparing. Reopen Practice Setup.');
        startedAt.current=new Date().toISOString();
        const options:Omit<PreparedSessionSandboxOptions,'srcdoc'|'token'>={session:{queue:launch.queue,supportedTypes:m.supported_types,moduleName:m.name,checkMode:config.checkMode,showCorrectAnswer:config.showCorrectAnswer,encounterMode:config.encounterMode,repeatIncorrect:config.repeatIncorrect,timerSeconds:config.timerEnabled?config.timerSeconds:undefined},
          onState:s=>{if(!cancelled)setState(s);},
          onStarted:()=>{if(!cancelled)setActive(true);},
          onRequest:k=>{if(!cancelled){mounted.current?.setPaused(true);closeMenu();setConfirm(previous=>previous==='defeat'?'defeat':k==='finish_requested'?'finish':k==='defeat_requested'?'defeat':'exit');}},
          onComplete:r=>{if(!cancelled)finish(r);},
          onError:(message,snapshot)=>{if(!cancelled){setActive(false);setConfirm(null);setError(message);setRecovery(snapshot);}},
        };
        const manifest = !m.is_compiled_app && !assets ? p.repo.getUniversalAssetManifest(m.id) : null;
        if (manifest && manifest.entries.length > 0) {
          const leaseId = `launch:session:${m.id}:${crypto.randomUUID()}`;
          activeLeaseId = leaseId;
          await acquireLaunchAssetLease(leaseId, manifest.entries.map((entry) => entry.digest));
          if (cancelled || !host.current) {
            void releaseLaunchAssetLease(leaseId);
            return;
          }
        }
        const assetSource =
          manifest && manifest.entries.length > 0
            ? createRepositoryAssetByteSource(p.repo, m.id, manifest)
            : undefined;
        mounted.current=m.is_compiled_app
          ?mountImportedSessionSandbox(host.current,m.compiled_html!,options)
          :mountSessionSandbox(host.current,{...options,assets,assetSource,source:{...source,...bundles}});
      }catch(e){if(!cancelled)setError(e instanceof Error?e.message:'Unable to start session game.');}
    }
    void start();
    return()=>{
      cancelled=true;alive.current=false;
      const disposePromise = mounted.current?.dispose();
      mounted.current=null;
      const leaseToRelease = activeLeaseId;
      activeLeaseId = null;
      if (leaseToRelease) {
        if (disposePromise) void disposePromise.finally(() => releaseLaunchAssetLease(leaseToRelease));
        else void releaseLaunchAssetLease(leaseToRelease);
      }
    };
  },[launch,p.repo]);
  function confirmAction(){
    const action=hasTerminalDefeat()?'defeat':currentConfirm;setConfirm(null);
    if(action==='finish'||action==='defeat'){
      if(recovery)finish(recovery);else mounted.current?.finish(action==='defeat'?'defeat':'completed');
    }else if(action==='exit'||action==='standard'){
      void (async()=>{await mounted.current?.dispose();if(alive.current){if(action==='standard')callbacks.current.onRestartStandard();else callbacks.current.onExit();}})();
    }
  }
  const reviewQueue=completion&&launch.config.repeatIncorrect&&!launch.config.encounterMode?buildIncorrectReviewQueue(completion.attempts):[];
  const reviewModel=completion?buildSessionReviewPresentation({
    title:launch.module.name,
    reason:completion.reason,
    attempts:completion.attempts,
    recordableCount:completion.recordable.length,
    showCorrectAnswer:launch.config.showCorrectAnswer,
    gameName:launch.module.name,
    encounter:completion.encounter,
    isSample:false,
    saveStatus,
    saveError,
    repeatIncorrect:Boolean(launch.config.repeatIncorrect&&!launch.config.encounterMode),
    round:p.round,
    retryCount:reviewQueue.length,
  }):null;
  const controls=<div className="flex flex-wrap gap-2">
        {!launch.config.encounterMode&&<><button type="button" className={secondary} disabled={!active||!state||state.index===0} onClick={()=>{closeMenu();mounted.current?.navigate((state?.index??0)-1);}}>Previous</button>
        <button type="button" className={secondary} disabled={!active||!state||state.index>=state.total-1} onClick={()=>{closeMenu();mounted.current?.navigate((state?.index??0)+1);}}>Next</button>
        <button type="button" className={secondary} disabled={!active||!state?.answer||state.editing} onClick={()=>{closeMenu();mounted.current?.reopenAnswer();}}>{launch.config.checkMode==='review_at_end'?'Edit Answer':'Retry Item'}</button></>}
        <button type="button" className={primary} disabled={!active&&!recovery} onClick={()=>{closeMenu();setConfirm('finish');}}>Finish &amp; Review</button>
        <button type="button" className={secondary} onClick={()=>{closeMenu();setConfirm('exit');}}>Exit Session</button>
      </div>;
  const feedback=!completion&&state?.feedback&&<div className="holo-card rounded-xl p-3 text-sm"><p role="status">{state.feedback.feedback}</p>{launch.config.showCorrectAnswer!==false&&!state.feedback.isCompletionOnly&&<p>Expected: {state.feedback.correctAnswerDisplay}</p>}{launch.config.showCorrectAnswer!==false&&state.feedback.explanation&&<p>Explanation: {state.feedback.explanation}</p>}</div>;
  const status=(state?'Item '+(state.index+1)+' of '+state.total:'Preparing session game')+(state?.encounter?' · Pass '+state.encounter.pass:launch.config.repeatIncorrect?' · Round '+p.round:'');
  return <div ref={root} className={immersive?'immersive-game-host session-immersive-host':'mx-auto max-w-5xl px-4 py-6 space-y-4'} aria-label={launch.module.name+' session game'}>
    {!immersive&&<div className="holo-card rounded-2xl p-4 space-y-3">
      <h1 className="text-lg font-bold">{launch.module.name}</h1>
      <p className="text-sm">{completion?'Session Complete':status}</p>
      {!completion&&!defeatPending&&controls}
      {feedback}
    </div>}
    <div ref={host} hidden={!immersive} className="immersive-game-stage session-immersive-stage" aria-label="Session game stage"/>
    {immersive&&<>
      {!currentConfirm&&<button type="button" className="immersive-game-menu session-immersive-menu" aria-label="Session game menu" onClick={openMenu}>
        <Menu size={19} aria-hidden="true"/><span className="session-immersive-title">{launch.module.name}</span>
        <span>{status}</span>{state&&<span>{state.answeredCount}/{state.total} answered</span>}
        {state?.remainingSeconds!=null&&<span aria-label="Time remaining" className="tabular-nums">{formatRemainingTime(state.remainingSeconds)}</span>}
      </button>}
      {!active&&<p role="status" className="session-immersive-loading">Loading game…</p>}
      <dialog ref={menu} aria-label="Session game controls" className="session-immersive-dialog app-confirm-dialog m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border-0 bg-transparent p-0 backdrop:bg-slate-950/60"
        onClose={()=>{if(!currentConfirm&&!hasTerminalDefeat())mounted.current?.setPaused(false);}} onClick={e=>{if(e.target===e.currentTarget)closeMenu();}}>
        <div className="holo-modal rounded-2xl p-4 space-y-3 text-slate-900 dark:text-slate-100">
          <h1 className="text-lg font-bold">{launch.module.name}</h1><p className="text-sm">{status}</p>
          {feedback}
          {state?.editing&&<p className="text-sm">Your previous answer is retained until you submit a replacement.</p>}
          {!defeatPending&&<button type="button" className={primary+' w-full'} onClick={closeMenu}>Resume Game</button>}
          {!defeatPending&&controls}
          {!defeatPending&&fullscreenSupported&&<button type="button" className={secondary+' w-full flex items-center justify-center gap-2'} onClick={()=>{closeMenu();void toggleFullscreen();}}><Maximize2 size={17}/>{nativeFullscreen?'Exit device fullscreen':'Device fullscreen'}</button>}
          {fullscreenNotice&&<p role="status" className="text-xs">{fullscreenNotice}</p>}
        </div>
      </dialog>
    </>}
    {!completion&&error&&!defeatPending&&<div className="holo-card rounded-2xl p-4 space-y-3"><h2 className="font-semibold">Unable to continue game</h2><p role="alert">{error}</p><p className="text-sm">Finish and review accepted responses, or discard this session and start Study Standard.</p><button type="button" className={secondary} onClick={()=>setConfirm('standard')}>Restart with Study Standard</button></div>}
    {completion&&reviewModel&&<SessionResultsView
      model={reviewModel}
      retryCount={reviewQueue.length}
      retryLabel={`Continue Review (${reviewQueue.length})`}
      retryDisabled={saveStatus!=='saved'}
      onRetryMissed={()=>p.onNextReview(reviewQueue)}
      onRetrySave={()=>void save()}
      exitDisabled={saveStatus!=='saved'}
      onExit={p.onExit}
    />}
    <ConfirmDialog open={currentConfirm!==null} title={currentConfirm==='defeat'?SESSION_DEFEAT_TITLE:currentConfirm==='finish'?'Finish study session?':currentConfirm==='standard'?'Restart with Study Standard?':'Exit study session?'} description={currentConfirm==='defeat'?SESSION_DEFEAT_MESSAGE+' Your accepted responses will be saved.':currentConfirm==='finish'?(state?.encounter&&!state.encounter.eligible?'End the encounter early and save accepted responses without completing its study victory requirement.':'Review and save the accepted responses using StudyVerse grading.'):'Current session responses will be discarded if you continue.'} confirmOnly={currentConfirm==='defeat'} confirmLabel={currentConfirm==='defeat'||currentConfirm==='finish'?'Finish & Review':currentConfirm==='standard'?'Discard and Restart':'Discard and Exit'} destructive={currentConfirm==='exit'||currentConfirm==='standard'} onConfirm={confirmAction} onCancel={()=>{if(!hasTerminalDefeat()&&!defeatPending)setConfirm(null);}}/>
  </div>;
}
