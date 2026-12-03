import {compileMultiFileRuntime,normalizeProjectFiles,validateProjectFiles} from '../multiFileBundler';
import type {LocalEngineBundles,LocalEngineSourceProject} from './localEngineProject';
import {SESSION_PROTOCOL_VERSION} from './sessionController';
import {SANDBOX_CSP_POLICY} from './sandboxPolicy';
import {isSessionFrameworkSupported} from './sessionFrameworkPolicy';

export const MAX_SESSION_DOCUMENT_BYTES=2*1024*1024;
export type SessionSourceOptions=LocalEngineSourceProject&LocalEngineBundles;

/** The guest bootstrap is inert on the host. Only compiled source inside
 * an opaque-origin iframe executes it. No legacy item SDK or answer keys. */
export function buildSessionSandboxDocument(source:SessionSourceOptions,token:string):string{
  if(!isSessionFrameworkSupported(source.framework)||!token)throw Error('Session runtime currently requires a Vanilla JavaScript project.');
  const project=normalizeProjectFiles(source.framework,source.files,source.entryFile,source.sourceCode);
  if(!/\.js$/i.test(project.entryFile)||project.files.some(f=>!/\.(js|css|json)$/i.test(f.path)))throw Error('Session runtime requires JavaScript, CSS or JSON source files and a JavaScript entry.');
  if(validateProjectFiles('vanilla',project.files,project.entryFile,Boolean(source.threeBundle),Boolean(source.babylonBundle)).some(d=>d.severity==='error'))throw Error('Fix session project diagnostics before preview.');
  const compiled=compileMultiFileRuntime({...source,files:project.files,entryFile:project.entryFile,opaqueModuleIds:true});
  const factories=compiled.moduleFactories.join(',\n');
  // Reject HTML raw-text termination variants not escaped by the legacy
  // compiler. CSS output must have only its generated closing tag.
  if(/<\/script/i.test(factories)||compiled.cssTags.some(tag=>/<\/style/i.test(tag.slice(0,-8))))throw Error('Invalid inline session project content.');
  const json=(v:unknown)=>JSON.stringify(v).replace(/</g,'\\u003c');
  const html=`<!doctype html>
<html><head><meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP_POLICY}">
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<style>html,body{margin:0;min-height:100%;background:#0f172a;color:#f8fafc;font-family:system-ui,sans-serif}*{box-sizing:border-box}button:focus-visible,input:focus-visible{outline:2px solid #818cf8;outline-offset:2px}</style>
${compiled.cssTags.join('\n')}
</head><body><div id="game-root"></div><script>
(function(){
  'use strict';
  const token=${json(token)},version=${SESSION_PROTOCOL_VERSION},container=document.getElementById('game-root');
  let state=null,started=false,disposed=false,cleanup=null;
  const listeners=new Set();
  const send=(type,fields={})=>window.parent.postMessage({version,token,type,...fields},'*');
  const report=error=>send('STUDYVERSE_SESSION_ERROR',{message:String(error&&error.message||error).slice(0,1000)});
  function close(){
    if(disposed)return;
    disposed=true;listeners.clear();
    window.removeEventListener('message',receive);
    window.removeEventListener('error',onError);
    window.removeEventListener('unhandledrejection',onRejection);
    window.removeEventListener('pagehide',close);
    try{if(typeof cleanup==='function')cleanup();}catch(e){report(e);}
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
  });
  window.__STUDYVERSE_CSS__=${json(compiled.cssMap)};
  const modules={${factories}},cache=Object.create(null);
  function load(id){
    if(Object.hasOwn(cache,id))return cache[id].exports;
    if(!Object.hasOwn(modules,id))throw Error('Session module unavailable.');
    const m={exports:{}};cache[id]=m;
    modules[id](m,m.exports,load);return m.exports;
  }
  function receive(event){
    const d=event.data;
    if(event.source!==window.parent||!d||d.token!==token||d.version!==version||disposed)return;
    if(d.type==='STUDYVERSE_SESSION_DISPOSE'){close();return;}
    if(d.type!=='STUDYVERSE_SESSION_STATE'||!d.state||d.state.version!==version||!Number.isSafeInteger(d.state.revision)||state&&d.state.revision<state.revision)return;
    state=structuredClone(d.state);
    try{
      if(!started){
        started=true;
        const entry=load(${json(compiled.entryModuleId)});
        if(typeof entry.renderSession!=='function')throw Error('Export renderSession(ctx) from the session entry.');
        cleanup=entry.renderSession(ctx);
        if(cleanup!==undefined&&typeof cleanup!=='function')throw Error('renderSession must return a cleanup function or nothing.');
        send('STUDYVERSE_SESSION_STARTED');
      }else for(const listener of [...listeners])listener(structuredClone(state));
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
