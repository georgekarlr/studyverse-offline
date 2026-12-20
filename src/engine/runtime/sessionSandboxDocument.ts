import type {RunnableCodeOptimizer} from './runnableCodeOptimizer';
import {compileMultiFileRuntime,normalizeProjectFiles,validateProjectFiles} from '../multiFileBundler';
import {MAX_PACKAGED_RUNTIME_DOCUMENT_BYTES,type LocalEngineBundles,type LocalEngineSourceProject} from './localEngineProject';
import {SESSION_PROTOCOL_VERSION} from './sessionController';
import {isSessionRuntimeCandidate,isSessionEntryPath,isSessionSourcePath} from './sessionFrameworkPolicy';
import {buildGuestAssetRuntimeScript,hasWasmAsset} from './assets/guestAssetRuntime';
import type {AssetDescriptorEntry} from './assets/scopedAssetBroker';
import {
  SANDBOX_DOCUMENT_PREFIX,
  buildGuestCleanupHostScript,
  buildGuestConsoleCaptureScript,
  buildGuestModuleLoaderScript,
  buildGuestPolicyAndDiagnosticsScript,
  composeSandboxHtmlDocument,
  safeJsonForInlineScript,
  validateInlineProjectSafety,
} from './universal/sandboxBootstrap';
import { buildAdvisoryRuntimePolicy, type AdvisoryRuntimePolicy } from './universal/resourceBudget';

export const MAX_SESSION_DOCUMENT_BYTES=2*1024*1024;
export const SESSION_DOCUMENT_PREFIX=SANDBOX_DOCUMENT_PREFIX;
export type SessionSourceOptions=LocalEngineSourceProject&LocalEngineBundles&{codeOptimizer?:RunnableCodeOptimizer;assetManifest?:readonly AssetDescriptorEntry[];runtimePolicy?:Partial<AdvisoryRuntimePolicy>};

/** The guest bootstrap is inert on the host. Only compiled source inside
 * an opaque-origin iframe executes it. No legacy item SDK or answer keys. */
export function buildSessionSandboxDocument(source:SessionSourceOptions,token:string,captureConsole=false):string{
  if(!isSessionRuntimeCandidate(source.framework)||!token)throw Error('Unsupported session runtime framework or missing token.');
  const project=normalizeProjectFiles(source.framework,source.files,source.entryFile,source.sourceCode);
  if(!isSessionEntryPath(source.framework,project.entryFile)||project.files.some(f=>!isSessionSourcePath(source.framework,f.path)))throw Error('Invalid source files for the selected session runtime.');
  const allowThree=Boolean(source.threeBundle||source.packageBundles?.has('three'));
  const allowBabylon=Boolean(source.babylonBundle||source.packageBundles?.has('@babylonjs/core'));
  if(validateProjectFiles(source.framework,project.files,project.entryFile,allowThree,allowBabylon,true).some(d=>d.severity==='error'))throw Error('Fix session project diagnostics before preview.');
  const compiled=compileMultiFileRuntime({...source,files:project.files,entryFile:project.entryFile,opaqueModuleIds:true});
  const factories=compiled.moduleFactories.join(',\n');
  validateInlineProjectSafety(factories,compiled.cssTags);
  const json=safeJsonForInlineScript;
  const html=composeSandboxHtmlDocument({
    cssTags:compiled.cssTags,
    cspOptions:{allowWasm:compiled.requiresWasm || hasWasmAsset(source.assetManifest),allowWorkerBlob:compiled.requiresWorkerBlob},
    scriptBody:`  const token=${json(token)},version=${SESSION_PROTOCOL_VERSION},container=document.getElementById('game-root');
  let state=null,started=false,disposed=false,cleanup=null;
  ${buildGuestCleanupHostScript()}
  let sessionAssetsInstalled=false;
  function installSessionAssets(rawAssets){
    if(sessionAssetsInstalled)return;
    sessionAssetsInstalled=true;
    __installInlineLegacyAssets(rawAssets);
  }
  function disposeSessionAssets(){__disposeUniversalAssets();}
  const listeners=new Set();
  const send=(type,fields={})=>window.parent.postMessage({version,token,type,...fields},'*');
  const report=error=>send('STUDYVERSE_SESSION_ERROR',{message:String(error&&error.message||error).slice(0,1000)});
  ${buildGuestPolicyAndDiagnosticsScript({
    diagnosticEventType: 'STUDYVERSE_SESSION_DIAGNOSTIC',
    sampleCanvasDimensions: true,
    sendExpr: 'send',
    policy: { ...buildAdvisoryRuntimePolicy(), ...(source.runtimePolicy ?? {}) },
  })}
  ${buildGuestAssetRuntimeScript({tokenExpr:'token',manifest:source.assetManifest,includeLegacyGlbDecoder:true})}
  ${captureConsole?buildGuestConsoleCaptureScript('STUDYVERSE_SESSION_CONSOLE'):''}
  function close(){
    if(disposed)return;
    disposed=true;listeners.clear();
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
    submit:(answer,revision)=>request('STUDYVERSE_SESSION_SUBMIT',revision,{answer}),
    next:revision=>request('STUDYVERSE_SESSION_NEXT',revision),
    previous:revision=>request('STUDYVERSE_SESSION_PREVIOUS',revision),
    requestFinish:revision=>request('STUDYVERSE_SESSION_REQUEST_FINISH',revision),
    requestExit:revision=>request('STUDYVERSE_SESSION_REQUEST_EXIT',revision),
    requestDefeatReview:revision=>request('STUDYVERSE_SESSION_REQUEST_DEFEAT_REVIEW',revision),
    requestDefeatExit:revision=>request('STUDYVERSE_SESSION_REQUEST_DEFEAT_EXIT',revision), // Legacy alias.
  });
  window.__STUDYVERSE_CSS__=${json(compiled.cssMap)};
  ${buildGuestModuleLoaderScript(compiled.moduleFactories,'Session module unavailable.',false)}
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
    if(d.type!=='STUDYVERSE_SESSION_STATE'||!d.state||d.state.version!==version||!Number.isSafeInteger(d.state.revision)||state&&d.state.revision<state.revision)return;
    // postMessage already detached this snapshot. Public SDK reads and each
    // subscription still receive independent structured clones.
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
  const maxDocBytes=compiled.resolvedGraph.requiredBundleIds.length>0?MAX_PACKAGED_RUNTIME_DOCUMENT_BYTES:MAX_SESSION_DOCUMENT_BYTES;
  if(new TextEncoder().encode(html).byteLength>maxDocBytes)throw Error('Session runtime exceeds the document budget.');
  return html;
}
