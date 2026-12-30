import type {RunnableCodeOptimizer} from './runnableCodeOptimizer';
import {compileMultiFileRuntime,normalizeProjectFiles,validateProjectFiles} from '../multiFileBundler';
import type {LocalEngineBundles, LocalEngineSourceProject} from './localEngineProject';
import {SESSION_PROTOCOL_VERSION} from './sessionProtocol.js';
import {isSessionRuntimeCandidate,isSessionEntryPath,isSessionSourcePath} from './sessionFrameworkPolicy';
import type {AssetBackupEntry} from './assetBackupEntries';
import {buildGuestAssetRuntimeScript,hasWasmAsset,selectInlineAssets} from './assets/guestAssetRuntime';
import {
  fitsGuestDocumentBudget,
  buildGuestCleanupHostScript,
  buildGuestConsoleCaptureScript,
  buildGuestModuleLoaderScript,
  buildGuestPolicyAndDiagnosticsScript,
  composeSandboxHtmlDocument,
  safeJsonForInlineScript,
  validateInlineProjectSafety,
} from './universal/sandboxBootstrap';
import { buildAdvisoryRuntimePolicy, type AdvisoryRuntimePolicy } from './universal/resourceBudget';

export type SessionSourceOptions=LocalEngineSourceProject&LocalEngineBundles&{codeOptimizer?:RunnableCodeOptimizer;runtimePolicy?:Partial<AdvisoryRuntimePolicy>};

/** The guest bootstrap is inert on the host. Only compiled source inside
 * an opaque-origin iframe executes it. No legacy item SDK or answer keys. */
export function buildSessionSandboxDocument(source:SessionSourceOptions,token:string,captureConsole=false):string{
  return prepareSessionSandboxDocument(source,token,captureConsole).html;
}

export function prepareSessionSandboxDocument(source:SessionSourceOptions,token:string,captureConsole=false,assets?:readonly AssetBackupEntry[]){
  if(!isSessionRuntimeCandidate(source.framework)||!token)throw Error('Unsupported session runtime framework or missing token.');
  const project=normalizeProjectFiles(source.framework,source.files,source.entryFile,source.sourceCode);
  if(!isSessionEntryPath(source.framework,project.entryFile)||project.files.some(f=>!isSessionSourcePath(source.framework,f.path)))throw Error('Invalid source files for the selected session runtime.');
  if(validateProjectFiles(source.framework,project.files,project.entryFile,true,source.analysis).some(d=>d.severity==='error'))throw Error('Fix session project diagnostics before preview.');
  const compiled=compileMultiFileRuntime({...source,files:project.files,entryFile:project.entryFile,opaqueModuleIds:true});
  const factories=compiled.moduleFactories.join(',\n');
  validateInlineProjectSafety(factories,compiled.cssTags);
  const json=safeJsonForInlineScript;
  const playCanvas = compiled.resolvedGraph.requiredBundleIds.includes('playcanvas');
  const html = composeSandboxHtmlDocument({
    assetBytes:compiled.assetBytes,
    playCanvas,
    cssTags:compiled.cssTags,
    cspOptions:{allowWasm:compiled.requiresWasm || hasWasmAsset(source.assetManifest),allowWorkerBlob:compiled.requiresWorkerBlob},
    scriptBody:`  const token=${json(token)},version=${SESSION_PROTOCOL_VERSION},container=document.getElementById('game-root');
  let state=null,started=false,disposed=false,cleanup=null;
  ${buildGuestCleanupHostScript(compiled.requiresWorkerBlob)}
  let sessionAssetsInstalled=false;
  function installSessionAssets(rawAssets){
    if(sessionAssetsInstalled)return;
    sessionAssetsInstalled=true;
    __installInlineAssets(rawAssets);
  }
  function disposeSessionAssets(){__disposeUniversalAssets();}
  const listeners=new Set(),clockListeners=new Set();
  function notifyClock(){
    if(clockListeners.size)for(const listener of [...clockListeners])listener(state.remainingSeconds);
  }
  const send=(type,fields={})=>window.parent.postMessage({version,token,type,...fields},'*');
  const report=error=>send('STUDYVERSE_SESSION_ERROR',{message:String(error&&error.message||error).slice(0,1000)});
  ${buildGuestPolicyAndDiagnosticsScript({
    diagnosticEventType: 'STUDYVERSE_SESSION_DIAGNOSTIC',
    // A PlayCanvas report identifies its own device, even in multi-canvas scenes.
    sendExpr: 'send',
    policy: { ...buildAdvisoryRuntimePolicy(), ...(source.runtimePolicy ?? {}) },
  })}
  ${buildGuestAssetRuntimeScript({tokenExpr:'token',manifest:source.assetManifest,methods:compiled.resolvedGraph.assetMethods, basis:compiled.resolvedGraph.requiredBundleIds.includes('basis')})}
  ${captureConsole?buildGuestConsoleCaptureScript('STUDYVERSE_SESSION_CONSOLE'):''}
  function close(){
    if(disposed)return;
    disposed=true;listeners.clear();clockListeners.clear();
    window.removeEventListener('message',receive);
    window.removeEventListener('error',onError);
    window.removeEventListener('unhandledrejection',onRejection);
    window.removeEventListener('pagehide',onPageHide);
    try{if(typeof cleanup==='function')cleanup();}catch(e){report(e);}
    finally{try{runRegisteredSdkCleanups();}finally{disposeSessionAssets();}}
    container.replaceChildren();
    send('STUDYVERSE_SESSION_DISPOSED');
  }
  function onError(e){report(e.error||e.message);}
  function onRejection(e){report(e.reason);}
  function request(type,revision,fields={}){
    if(disposed||!state||revision!==state.revision)return false;
    send(type,{revision,...fields});return true;
  }
  const ctx=Object.freeze({
    container,
    getState:()=>state?structuredClone(state):null,
    subscribe(listener){
      if(disposed||typeof listener!=='function')throw Error('Invalid session subscription.');
      listeners.add(listener);
      if(state)listener(structuredClone(state));
      return ()=>listeners.delete(listener);
    },
    subscribeClock(listener){
      if(disposed||typeof listener!=='function')throw Error('Invalid clock subscription.');
      clockListeners.add(listener);
      listener(state.remainingSeconds);
      return ()=>clockListeners.delete(listener);
    },
    submit:(answer,revision)=>request('STUDYVERSE_SESSION_SUBMIT',revision,{answer}),
    next:revision=>request('STUDYVERSE_SESSION_NEXT',revision),
    previous:revision=>request('STUDYVERSE_SESSION_PREVIOUS',revision),
    requestFinish:revision=>request('STUDYVERSE_SESSION_REQUEST_FINISH',revision),
    requestExit:revision=>request('STUDYVERSE_SESSION_REQUEST_EXIT',revision),
    requestDefeatReview:revision=>request('STUDYVERSE_SESSION_REQUEST_DEFEAT_REVIEW',revision),
  });
  ${buildGuestModuleLoaderScript(compiled.moduleFactories,'Session module unavailable.')}
  function receive(event){
    const d=event.data;
    if(event.source!==window.parent||!d||d.token!==token||d.version!==version||disposed)return;
    if(d.type==='STUDYVERSE_SESSION_DISPOSE'){close();return;}
    if(d.type==='STUDYVERSE_SESSION_ASSETS'){
      if(started)return;
      try{
        installSessionAssets(d.assets);
      }catch(e){report(e);}
      return;
    }
    if(d.type==='STUDYVERSE_SESSION_CLOCK'){
      const seconds=d.remainingSeconds;
      if(!started||d.revision!==state.revision||state.remainingSeconds===null||
         !Number.isSafeInteger(seconds)||seconds<=0||seconds>=state.remainingSeconds)return;
      // Only the private snapshot is patched. Public snapshots stay detached.
      state.remainingSeconds=seconds;
      try{notifyClock();}catch(e){report(e);}
      return;
    }
    if(d.type!=='STUDYVERSE_SESSION_STATE'||!d.state||d.state.version!==version||!Number.isSafeInteger(d.state.revision)||state&&d.state.revision<state.revision)return;
    // postMessage already detached this snapshot. Public SDK reads and each
    // subscription still receive independent structured clones.
    const clockChanged=state?.remainingSeconds!==d.state.remainingSeconds;
    state=d.state;
    try{
      if(!started){
        started=true;
        installSessionAssets([]);
        const entry=load(${json(compiled.entryModuleId)});
        if(typeof entry.renderSession!=='function')throw Error('Export renderSession(ctx) from the session entry.');
        cleanup=entry.renderSession(ctx);
        if(cleanup!==undefined&&typeof cleanup!=='function')throw Error('renderSession must return a cleanup function or nothing.');
        send('STUDYVERSE_SESSION_STARTED');
      }else{
        if(clockChanged)notifyClock();
        for(const listener of [...listeners])listener(structuredClone(state));
      }
    }catch(e){report(e);}
  }
  function onPageHide(e){if(!e||!e.persisted)close();}
  window.addEventListener('message',receive);
  window.addEventListener('error',onError);
  window.addEventListener('unhandledrejection',onRejection);
  window.addEventListener('pagehide',onPageHide);
  send('STUDYVERSE_SESSION_READY');`,
  });
  if (!fitsGuestDocumentBudget(html, playCanvas))throw Error('Session runtime exceeds the document budget.');
  return {html,assets:compiled.assetBytes ? selectInlineAssets(assets,compiled.resolvedGraph) : undefined};
}
