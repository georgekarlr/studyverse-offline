import {compileMultiFileRuntime,normalizeProjectFiles,validateProjectFiles} from '../multiFileBundler';
import type {LocalEngineBundles,LocalEngineSourceProject} from './localEngineProject';
import {SESSION_PROTOCOL_VERSION} from './sessionController';
import {SANDBOX_CSP_POLICY} from './sandboxPolicy';
import {isSessionRuntimeCandidate,isSessionEntryPath,isSessionSourcePath} from './sessionFrameworkPolicy';
import {SESSION_CANVAS_GUEST_SOURCE} from './sessionCanvasGuest';
import {SESSION_ELEMENT_GUEST_SOURCE} from './sessionElementGuest';
import {SESSION_ASSET_GUEST_SOURCE} from './sessionAssetGuest';

export const MAX_SESSION_DOCUMENT_BYTES=2*1024*1024;
export const SESSION_DOCUMENT_PREFIX=`<!doctype html>\n<html><head><meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP_POLICY}">`;
export type SessionSourceOptions=LocalEngineSourceProject&LocalEngineBundles;

// Optional preview-only diagnostics. Do not serialize arbitrary objects or
// invoke getters/toJSON. The host independently validates and limits messages.
const SESSION_PREVIEW_CONSOLE_SOURCE=`
  let consoleCount=0;
  for(const level of ['log','info','warn','error']){
    const original=console[level].bind(console);
    console[level]=(...args)=>{
      if(!disposed&&consoleCount<200){
        consoleCount++;
        const text=args.slice(0,16).map(v=>v===null?'null':typeof v==='object'?'[object]':typeof v==='function'?'[function]':String(v).slice(0,2000)).join(' ').slice(0,2000);
        send('STUDYVERSE_SESSION_CONSOLE',{level,text});
      }
      original(...args);
    };
  }
`;

/** The guest bootstrap is inert on the host. Only compiled source inside
 * an opaque-origin iframe executes it. No legacy item SDK or answer keys. */
export function buildSessionSandboxDocument(source:SessionSourceOptions,token:string,captureConsole=false):string{
  if(!isSessionRuntimeCandidate(source.framework)||!token)throw Error('Unsupported session runtime framework or missing token.');
  const vanilla=source.framework==='vanilla',react=source.framework==='react',canvas2d=source.framework==='canvas2d',webComponents=source.framework==='web_components';
  const project=normalizeProjectFiles(source.framework,source.files,source.entryFile,source.sourceCode);
  if(!isSessionEntryPath(source.framework,project.entryFile)||project.files.some(f=>!isSessionSourcePath(source.framework,f.path)))throw Error('Invalid source files for the selected session runtime.');
  if(validateProjectFiles(source.framework,project.files,project.entryFile,Boolean(source.threeBundle),Boolean(source.babylonBundle)).some(d=>d.severity==='error'))throw Error('Fix session project diagnostics before preview.');
  const compiled=compileMultiFileRuntime({...source,files:project.files,entryFile:project.entryFile,opaqueModuleIds:true});
  const factories=compiled.moduleFactories.join(',\n');
  // Reject HTML raw-text termination variants not escaped by the legacy
  // compiler. CSS output must have only its generated closing tag.
  if(/<\/script/i.test(factories)||compiled.cssTags.some(tag=>/<\/style/i.test(tag.slice(0,-8))))throw Error('Invalid inline session project content.');
  const json=(v:unknown)=>JSON.stringify(v).replace(/</g,'\\u003c');
  const html=`${SESSION_DOCUMENT_PREFIX}
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<style>html,body{margin:0;min-height:100%;background:#0f172a;color:#f8fafc;font-family:system-ui,sans-serif}*{box-sizing:border-box}button:focus-visible,input:focus-visible{outline:2px solid #818cf8;outline-offset:2px}</style>
${compiled.cssTags.join('\n')}
</head><body><div id="game-root"></div>${compiled.reactRuntimeScript}<script>
(function(){
  'use strict';
  const token=${json(token)},version=${SESSION_PROTOCOL_VERSION},container=document.getElementById('game-root');
  let state=null,started=false,disposed=false,cleanup=null,renderUpdate=null,canvasRuntime=null;
  ${vanilla?SESSION_ASSET_GUEST_SOURCE:''}
  ${canvas2d?SESSION_CANVAS_GUEST_SOURCE:''}
  ${webComponents?SESSION_ELEMENT_GUEST_SOURCE:''}
  ${compiled.reactHelpers}
  const listeners=new Set();
  const send=(type,fields={})=>window.parent.postMessage({version,token,type,...fields},'*');
  const report=error=>send('STUDYVERSE_SESSION_ERROR',{message:String(error&&error.message||error).slice(0,1000)});
  ${captureConsole?SESSION_PREVIEW_CONSOLE_SOURCE:''}
  function close(){
    if(disposed)return;
    disposed=true;listeners.clear();
    window.removeEventListener('message',receive);
    window.removeEventListener('error',onError);
    window.removeEventListener('unhandledrejection',onRejection);
    window.removeEventListener('pagehide',close);
    try{if(typeof cleanup==='function')cleanup();}catch(e){report(e);}
    finally{canvasRuntime?.dispose();${vanilla?'disposeSessionAssets();':''}}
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
  const modules={${factories}},cache=Object.create(null);
  function load(id){
    ${react?"if(id==='__builtin:react')return window.React; if(id==='__builtin:react-dom'||id==='__builtin:react-dom/client')return window.ReactDOM;":""}
    if(Object.hasOwn(cache,id))return cache[id].exports;
    if(!Object.hasOwn(modules,id))throw Error('Session module unavailable.');
    const m={exports:{}};cache[id]=m;
    modules[id](m,m.exports,load);return m.exports;
  }
  function receive(event){
    const d=event.data;
    if(event.source!==window.parent||!d||d.token!==token||d.version!==version||disposed)return;
    if(d.type==='STUDYVERSE_SESSION_DISPOSE'){close();return;}
    if(d.type==='STUDYVERSE_SESSION_ASSETS'){
      if(started)return;
      try{
        ${vanilla?'installSessionAssets(d.assets);':"report(Error('Binary assets require a Vanilla JS session game.'));close();"}
      }catch(e){report(e);}
      return;
    }
    if(d.type!=='STUDYVERSE_SESSION_STATE'||!d.state||d.state.version!==version||!Number.isSafeInteger(d.state.revision)||state&&d.state.revision<state.revision)return;
    state=structuredClone(d.state);
    try{
      if(!started){
        started=true;
        ${vanilla?'installSessionAssets([]);':''}
        const entry=load(${json(compiled.entryModuleId)});
        ${react?`if(typeof entry.SessionGame!=='function')throw Error('Export a named SessionGame component from the React session entry.');
        const root=ReactDOM.createRoot(container,{onUncaughtError:report});
        cleanup=()=>root.unmount();
        let ready=false;
        const actions=Object.freeze({submit:ctx.submit,next:ctx.next,previous:ctx.previous,requestFinish:ctx.requestFinish,requestExit:ctx.requestExit,requestDefeatReview:ctx.requestDefeatReview,requestDefeatExit:ctx.requestDefeatExit});
        function SessionRoot({snapshot}){
          React.useEffect(()=>{if(!ready&&!disposed){ready=true;send('STUDYVERSE_SESSION_STARTED');}},[]);
          return React.createElement(entry.SessionGame,{state:snapshot,...actions});
        }
        renderUpdate=()=>root.render(React.createElement(SessionRoot,{snapshot:structuredClone(state)}));
        renderUpdate();`:webComponents?`cleanup=mountSessionElement(container,ctx,entry);
        send('STUDYVERSE_SESSION_STARTED');`:`if(typeof entry.renderSession!=='function')throw Error('Export renderSession(ctx) from the session entry.');
        ${canvas2d?'canvasRuntime=createSessionCanvas(container,report);':''}
        cleanup=entry.renderSession(${canvas2d?'Object.freeze({...ctx,...canvasRuntime.api})':'ctx'});
        if(cleanup!==undefined&&typeof cleanup!=='function')throw Error('renderSession must return a cleanup function or nothing.');
        send('STUDYVERSE_SESSION_STARTED');`}
      }else{
        if(renderUpdate)renderUpdate();
        for(const listener of [...listeners])listener(structuredClone(state));
      }
    }catch(e){report(e);}
  }
  window.addEventListener('message',receive);
  window.addEventListener('error',onError);
  window.addEventListener('unhandledrejection',onRejection);
  window.addEventListener('pagehide',close,{once:true});
  send('STUDYVERSE_SESSION_READY');
})();
</script></body></html>`;
  if(new TextEncoder().encode(html).byteLength>MAX_SESSION_DOCUMENT_BYTES)throw Error('Session runtime exceeds the 2 MiB document budget.');
  return html;
}
