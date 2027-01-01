import {withAnswerKeyboard} from './answerKeyboard';
import { acceptsAssetBytes } from './universal/sandboxBootstrap';
import {SESSION_PROTOCOL_VERSION} from './sessionProtocol.js';
import {gameFrameName} from '../../runtime/gameMode';
import {createSessionController,restoreSessionController,type PublicSessionState,type SessionCompletion,type SessionControllerSnapshot,type SessionFinishReason,type SessionRequestKind} from './sessionController';
import {sanitizeRuntimeText,MAX_RUNTIME_ERROR_MESSAGE_LENGTH,MAX_RUNTIME_CONSOLE_TEXT_LENGTH} from './runtimeMessageGate';
import type {RuntimeConsoleLevel} from './runtimeTypes';

type ControllerOptions=Parameters<typeof createSessionController>[0];
type Phase='loading'|'starting'|'active'|'disposing'|'disposed';

const REJECTION_DIAGNOSTICS:Partial<Record<string,string>>={
  stale_revision:'Host ignored a stale revision request from the session game.',
  invalid_answer:'Host rejected an invalid or incomplete learner answer payload.',
  already_answered:'Host ignored a duplicate submission for the already answered item.',
  out_of_bounds:'Host ignored an out-of-range item navigation request.',
  inactive:'Host ignored a game request because the session is paused, complete, or inactive.',
  invalid_envelope:'Host rejected a malformed session protocol message.',
  unknown_type:'Host ignored an unknown session protocol message type.',
};

export function formatSessionRejectionDiagnostic(reason:string):string{
  return REJECTION_DIAGNOSTICS[reason]??'Host rejected a session game request.';
}
import type {AssetBackupEntry} from './assetBackupEntries';
import {attachScopedAssetBroker,type AssetByteSource,type BindAssetStats} from './assets/scopedAssetBroker';
import {validateGuestDiagnosticPayload,type GuestGraphicsDiagnosticPayload} from './graphicsDiagnostics';

export interface PreparedSessionSandboxOptions{
  srcdoc:string;
  token:string;
  assets?:readonly AssetBackupEntry[];
  assetSource?:AssetByteSource;
  session:Omit<ControllerOptions,'token'|'now'>;
  initialSnapshot?:SessionControllerSnapshot;
  /** Trusted recovery consumers only; the public guest never sees this. */
  reuseRecoveryQueue?:boolean;
  /** Managed failure recovery keeps the pre-completion controller checkpoint. */
  preserveFailureSnapshot?:boolean;
  onState?:(state:PublicSessionState)=>void;
  onClock?:(remainingSeconds:number|null)=>void;
  onSnapshot?:(snapshot:SessionControllerSnapshot)=>void;
  onStarted?:()=>void;
  onRequest?:(kind:SessionRequestKind)=>void;
  onComplete?:(completion:SessionCompletion)=>void;
  onError?:(message:string,recovery:SessionCompletion|null)=>void;
  /** Optional disposable preview diagnostic sink; never part of grading. */
  onConsole?:(level:RuntimeConsoleLevel,text:string)=>void;
  onDiagnostic?:(payload:GuestGraphicsDiagnosticPayload)=>void;
  bindAssetStats?: BindAssetStats;
}
export interface MountedSessionSandbox{
  readonly frame:HTMLIFrameElement;
  getPhase():Phase;
  getState():PublicSessionState;
  exportSnapshot():SessionControllerSnapshot;
  navigate(index:number):boolean;
  reopenAnswer():boolean;
  setPaused(paused:boolean):void;
  finish(reason?:'completed'|'defeat'):SessionCompletion|null;
  dispose():Promise<void>;
}

/** Trusted host browser adapter. The caller owns confirmation and recording. */
export function mountPreparedSessionSandbox(host:HTMLElement,options:PreparedSessionSandboxOptions):MountedSessionSandbox{
  const {token,srcdoc}=options;
  if(!token||!srcdoc)throw Error('Missing prepared session document.');
  if(options.assets&&(!Array.isArray(options.assets)||options.assets.length>4))throw Error('Invalid prepared session assets.');
  const delivery=acceptsAssetBytes(srcdoc);
  const scopedAssets=delivery && options.assets?.length?options.assets.map(entry=>({...entry})):undefined;
  const controller=options.initialSnapshot
    ? restoreSessionController(options.initialSnapshot,{token,now:()=>performance.now()})
    : createSessionController({...options.session,token,now:()=>performance.now()});
  let failureSnapshot:SessionControllerSnapshot|undefined;
  const exportSnapshot=()=>failureSnapshot??controller.exportSnapshot(Boolean(options.reuseRecoveryQueue));
  const frame=document.createElement('iframe');
  frame.setAttribute('sandbox','allow-scripts');
  frame.title=options.session.moduleName;
  frame.style.cssText='display:block;width:100%;height:100%;min-height:240px;border:0';
  frame.name = gameFrameName(!!options.onDiagnostic);
  frame.srcdoc=withAnswerKeyboard(srcdoc);
  let phase:Phase='loading',lastSecond:number|null=null,lastRevision=-1,loads=0,consoleCount=0,rejectionConsoleCount=0;
  let disposal:Promise<void>|undefined,resolveDisposal:(()=>void)|undefined;
  let disposalTimeout:number|undefined,clockTimer:number|undefined,startupTimeout:number|undefined;
  const post=(type:string,fields:Record<string,unknown>={})=>frame.contentWindow?.postMessage({version:SESSION_PROTOCOL_VERSION,token,type,...fields},'*');
  const assetBroker=delivery && options.assetSource?attachScopedAssetBroker({
    getExpectedWindow:()=>frame.contentWindow,
    token,
    source:options.assetSource,
    isActive:()=>phase!=='disposing'&&phase!=='disposed',
    bindAssetStats:options.bindAssetStats,
    onManagedFailure:(_code,message)=>fail(message),
    onDiagnostic:(level,text)=>{
      if(options.onConsole&&consoleCount<200){
        consoleCount++;
        options.onConsole(level,sanitizeRuntimeText(text,MAX_RUNTIME_CONSOLE_TEXT_LENGTH));
      }
    },
  }):null;
  const stopTimers=()=>{window.clearTimeout(clockTimer);window.clearTimeout(startupTimeout);};
  function remove(){
    if(phase==='disposed')return;
    phase='disposed';stopTimers();window.clearTimeout(disposalTimeout);
    assetBroker?.dispose();
    window.removeEventListener('message',receive);frame.removeEventListener('load',onLoad);
    frame.remove();resolveDisposal?.();
  }
  function dispose(){
    if(disposal)return disposal;
    if(phase==='disposed')return Promise.resolve();
    const notify=phase==='active'||phase==='starting';
    phase='disposing';controller.dispose();stopTimers();assetBroker?.dispose();
    const frameDisposed=new Promise<void>(resolve=>{resolveDisposal=resolve;});
    disposal=options.preserveFailureSnapshot
      ?Promise.all([frameDisposed,assetBroker?.drainDisposed()]).then(()=>undefined):frameDisposed;
    if(notify){
      frame.style.display='none';
      disposalTimeout=window.setTimeout(remove,350);
      post('STUDYVERSE_SESSION_DISPOSE');
    }else remove();
    return disposal;
  }
  function fail(message:string){
    if(phase==='disposing'||phase==='disposed')return;
    // Retain the trusted completion snapshot for an explicit host recovery
    // decision. Never record automatically on a guest error.
    if(options.preserveFailureSnapshot){
      // Capture before finish mutates the controller. Subsequent lifecycle
      // flushes and explicit retries must not persist a synthetic completion.
      failureSnapshot=controller.exportSnapshot(Boolean(options.reuseRecoveryQueue));
    }
    const recovery=controller.finish('completed');
    void dispose();
    if(failureSnapshot)options.onSnapshot?.(failureSnapshot);
    options.onError?.(sanitizeRuntimeText(message,MAX_RUNTIME_ERROR_MESSAGE_LENGTH),recovery);
  }
  function publish(state=controller.getState(),emitSnapshot=false){
    const clockChanged=lastRevision<0||lastSecond!==state.remainingSeconds;
    lastRevision=state.revision;
    lastSecond=state.remainingSeconds;
    post('STUDYVERSE_SESSION_STATE',{state});
    if(clockChanged)options.onClock?.(lastSecond);
    // getState is already detached; postMessage copies it before host delivery.
    options.onState?.(state);
    if(emitSnapshot)options.onSnapshot?.(exportSnapshot());
  }
  function complete(reason:SessionFinishReason){
    if(phase!=='active')return null;
    const result=controller.finish(reason);
    if(result){options.onSnapshot?.(exportSnapshot());void dispose();options.onComplete?.(result);}
    return result;
  }
  const isActivePhase=()=>phase==='active';
  function tick(){
    if(phase!=='active')return;
    const ms=controller.getRemainingMs();
    if(ms===null)return;
    if(ms===0){complete('timeout');return;}
    // Align to the authoritative deadline, including fractional restores and
    // late wakeups. A delayed callback skips missed seconds without drift.
    const second=Math.ceil(ms/1000);
    clockTimer=window.setTimeout(tick,Math.ceil(ms-(second-1)*1000));
    if(second===lastSecond)return;
    lastSecond=second;
    post('STUDYVERSE_SESSION_CLOCK',{revision:lastRevision,remainingSeconds:second});
    options.onClock?.(second);
  }
  function onLoad(){
    loads++;
    if(loads>1&&phase!=='disposing'&&phase!=='disposed')fail('Session game navigated away from its prepared document.');
  }
  function receive(event:MessageEvent){
    const d=event.data;
    if(event.origin!=='null'||!frame.contentWindow||event.source!==frame.contentWindow||!d||typeof d!=='object'||Array.isArray(d)||d.version!==SESSION_PROTOCOL_VERSION||d.token!==token)return;
    const exact=(keys:string[])=>Object.keys(d).length===keys.length&&keys.every(k=>Object.hasOwn(d,k));
    const common=['type','version','token'];
    if(phase==='disposing'){
      if(d.type==='STUDYVERSE_SESSION_DISPOSED'&&exact(common))remove();
      return;
    }
    if(phase==='disposed')return;
    if(d.type==='STUDYVERSE_SESSION_CONSOLE'){
      if(options.onConsole&&(phase==='starting'||phase==='active')&&consoleCount<200&&exact([...common,'level','text'])&&['log','info','warn','error'].includes(d.level)&&typeof d.text==='string'){
        consoleCount++;options.onConsole(d.level as RuntimeConsoleLevel,sanitizeRuntimeText(d.text,MAX_RUNTIME_CONSOLE_TEXT_LENGTH));
      }
      return;
    }
    if(d.type==='STUDYVERSE_SESSION_DIAGNOSTIC'){
      if(options.onDiagnostic&&(phase==='starting'||phase==='active')&&exact([...common,'payload'])){
        const validated=validateGuestDiagnosticPayload(d.payload);
        if(validated.ok)options.onDiagnostic(validated.payload);
      }
      return;
    }
    if(d.type==='STUDYVERSE_SESSION_ERROR'){
      if(exact([...common,'message'])&&typeof d.message==='string')fail(d.message);
      return;
    }
    if(d.type==='STUDYVERSE_SESSION_READY'&&phase==='loading'&&exact(common)){
      phase='starting';
      if(scopedAssets)post('STUDYVERSE_SESSION_ASSETS',{assets:scopedAssets});
      publish(controller.getState(),false);return;
    }
    if(d.type==='STUDYVERSE_SESSION_STARTED'&&phase==='starting'&&exact(common)){
      phase='active';window.clearTimeout(startupTimeout);options.onStarted?.();tick();
      // tick can complete a restored expired session synchronously.
      if(isActivePhase()){
        options.onSnapshot?.(exportSnapshot());
      }
      return;
    }
    if(phase!=='active')return;
    const decision=controller.handleMessage({source:event.source,expectedSource:frame.contentWindow,data:d});
    if(!decision.accepted){
      if(options.onConsole&&consoleCount<200&&rejectionConsoleCount<50){
        consoleCount++;rejectionConsoleCount++;
        options.onConsole('warn',formatSessionRejectionDiagnostic(decision.reason));
      }
      return;
    }
    publish(decision.state,true);
    if(decision.kind!=='state')options.onRequest?.(decision.kind);
  }
  window.addEventListener('message',receive);
  frame.addEventListener('load',onLoad);
  startupTimeout=window.setTimeout(()=>fail('Session game did not start.'),10000);
  host.append(frame);
  return {frame,getPhase:()=>phase,getState:controller.getState,exportSnapshot,
    navigate(index){if(phase!=='active'||!controller.navigate(index))return false;publish(controller.getState(),true);return true;},
    reopenAnswer(){if(phase!=='active'||!controller.reopenAnswer())return false;publish(controller.getState(),true);return true;},
    setPaused(paused){if(phase==='active'&&controller.setPaused(paused))publish(controller.getState(),false);},
    finish:(reason='completed')=>complete(reason),dispose};
}
