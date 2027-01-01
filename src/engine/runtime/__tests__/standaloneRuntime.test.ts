import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildRunnableAppHtml} from '../../runnableAppBuilder';
import {buildMultiFileSandboxSrcDoc} from '../../multiFileBundler';
import {buildGuestSdkFactoryCode} from '../universal/guestSdkSource';
import {prepareSessionSandboxDocument} from '../sessionSandboxDocument';
import {buildProjectAssetRuntime} from '../assets/guestAssetRuntime';
import {resolveModuleGraph} from '../universal/moduleGraphResolver';
import {guestSource} from '../universal/guestSource';
import {installStandalonePresentation} from '../standalonePresentation';

const project={name:'Test',supportedType:'multiple_choice' as const,framework:'vanilla' as const,entryFile:'main.js'};

test('Lifecycle cancellation releases only the chosen registration, exactly once',t=>{
  t.mock.timers.enable({apis:['setInterval','setTimeout']});
  const factory=buildGuestSdkFactoryCode(['createLifecycle']);
  const {createLifecycle}=new Function('window','module','('+factory+')(module);return module.exports;')({}, {exports:{}});
  const life=createLifecycle(), target=new EventTarget();
  const remove=t.mock.method(target,'removeEventListener');
  let events=0,timers=0,intervals=0,disposed=0;
  const off=life.onEvent(target,'ping',()=>events++);
  const timeout=life.setTimeout(()=>timers++,20);
  const interval=life.setInterval(()=>intervals++,10);
  const unregister=life.add(()=>disposed++);
  target.dispatchEvent(new Event('ping'));
  t.mock.timers.tick(10);
  for (const cancel of [off,timeout,interval,unregister]) {cancel();cancel();}
  life.setTimeout(()=>timers++,5);
  life.onEvent(target,'ping',()=>events++);
  target.dispatchEvent(new Event('ping'));
  t.mock.timers.tick(20);
  life.dispose();
  target.dispatchEvent(new Event('ping'));
  t.mock.timers.tick(20);
  assert.deepEqual({events,timers,intervals,disposed},{events:2,timers:1,intervals:1,disposed:0});
  assert.equal(remove.mock.callCount(),2);
});

test('Standard replay and final exit release SDK resources without installing a renderer',()=>{
  const html=buildRunnableAppHtml({...project,sourceCode:`
    import {createLifecycle,createResourceTracker} from 'studyverse/sdk';
    export function renderGame(ctx){
      createLifecycle().onEvent(ctx.container,'ping',()=>ctx.container.calls++);
      createResourceTracker().retain('item',{destroy(){ctx.container.released++;}},{bytes:16});
    }`});
  assert.doesNotMatch(html,/attachPlayCanvas|__installInlineAssets|__createTrackedWorker/);
  const root=Object.assign(new EventTarget(),{calls:0,released:0});
  const reset=new EventTarget();
  const win=Object.assign(new EventTarget(),{parent:{postMessage:(message:unknown)=>assert.fail(JSON.stringify(message))}});
  const doc=Object.assign(new EventTarget(),{getElementById:(id:string)=>
    id==='game-root'?root:id==='sv-standalone-reset'?reset:null});
  new Function('window','document',html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>')))(win,doc);
  for(let i=0;i<5;i++)reset.dispatchEvent(new Event('click'));
  win.dispatchEvent(Object.assign(new Event('pagehide'),{persisted:true}));
  root.dispatchEvent(new Event('ping'));
  assert.deepEqual([root.calls,root.released],[1,5]);
  win.dispatchEvent(new Event('pagehide'));
  root.dispatchEvent(new Event('ping'));
  assert.deepEqual([root.calls,root.released],[1,6]);
});

test('Play Again cancels the old load, releases leases and URLs, and reuses only the inline source',async t=>{
  const file={path:'star.png',mediaType:'image/png',byteLength:4,dataBase64:'dGVzdA=='};
  const manifest=[{path:file.path,mimeType:file.mediaType,byteLength:file.byteLength}];
  const html=buildRunnableAppHtml({...project,sourceCode:`
    export function renderGame(ctx){
      const r=ctx.container, api=window.StudyVerseAssets, run=++r.run;
      r.apis.push(api);
      r.leases.push(api.acquireLease('star.png'));
      r.url=api.getObjectUrl('star.png',{revision:String(run)});
      r.stage=api.loadProgressive({background:['star.png'],load(){r.loaded.push(run);}});
      if(run===2) return ()=>api.dispose();
    }`},{manifest,block:()=>'<script id="studyverse-inline-assets" type="application/json">[]</script>'});
  const root={run:0,loaded:[] as number[],apis:[] as any[],leases:[] as any[],url:Promise.resolve(''),stage:Promise.resolve<any>(null)};
  const reset=new EventTarget();
  const block={textContent:JSON.stringify([file]),remove:t.mock.fn()};
  const doc=Object.assign(new EventTarget(),{getElementById:(id:string)=>id==='game-root'?root:
    id==='sv-standalone-reset'?reset:id==='studyverse-inline-assets'?block:null});
  const win=Object.assign(new EventTarget(),{parent:{postMessage:(event:unknown)=>assert.fail(JSON.stringify(event))}});
  const pending=new Map<number,()=>void>(),urls=new Set<string>();
  let seq=0;
  class Url {
    static createObjectURL(){const url='blob:sample/'+root.run;urls.add(url);return url;}
    static revokeObjectURL(url:string){urls.delete(url);}
  }
  const decode=t.mock.method(Uint8Array,'fromBase64');
  const script=html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>'));
  new Function('window','document','URL','requestIdleCallback','cancelIdleCallback',script)(
    win,doc,Url,(fn:()=>void)=>{pending.set(++seq,fn);return seq;},(id:number)=>pending.delete(id));
  const results=[];
  for(let run=1;run<=5;run++){
    if(run>1) reset.dispatchEvent(new Event('click'));
    const stage=await root.stage;
    results.push(stage.finished);
    assert.equal(await root.url,'blob:sample/'+run);
    assert.deepEqual([...urls],['blob:sample/'+run]);
    assert.equal(pending.size,1);
    const api=root.apis[run-1];
    for (const old of root.leases.slice(0,-1)) {
      assert.equal(api.releaseLease(old),false);
      assert.equal(api.releaseLease(old.token),false);
      assert.equal(old.release(),false);
    }
    assert.equal(api.getStats().leasedCount,1);
    assert.equal(api.release(file.path),false);
    (await api.readBytes(file.path)).fill(0);
    assert.equal(await api.readText(file.path),'test');
    if (run>1) await assert.rejects(root.apis[run-2].readBytes(file.path),/disposed/);
  }
  for(const ready of pending.values())ready();
  assert.deepEqual((await Promise.all(results)).map(s=>s.phase),['cancelled','cancelled','cancelled','cancelled','complete']);
  assert.deepEqual(root.loaded,[5]);
  assert.equal(block.remove.mock.callCount(),1);
  assert.equal(decode.mock.callCount(),1);
  win.dispatchEvent(new Event('pagehide'));
  assert.equal(urls.size,0);
  for(const api of root.apis){
    assert.equal(api.getStats().disposed,true);
    assert.equal(api.getStats().leasedCount,0);
  }
});

test('SDK cleanup, policy and diagnostic dependencies are selected independently',()=>{
  function preview(name:string) {
    const sourceCode=`import {${name}} from 'studyverse/sdk'; export function renderGame(){return ${name}();}`;
    return buildMultiFileSandboxSrcDoc({...project,sourceCode,token:'t',publicItemPayload:{}});
  }
  const lifecycle=preview('createLifecycle');
  assert.match(lifecycle,/function runRegisteredSdkCleanups/);
  assert.doesNotMatch(lifecycle,/__pendingFrameStats|workingSetBudgetBytes/);
  const caps=preview('detectCapabilities');
  assert.match(caps,/Object.defineProperty\(window,'__STUDYVERSE_POLICY__'/);
  assert.doesNotMatch(caps,/__pendingFrameStats|function runRegisteredSdkCleanups/);
  const diagnostics=preview('reportGraphicsDiagnostic');
  assert.match(diagnostics,/__pendingFrameStats/);
  assert.doesNotMatch(diagnostics,/workingSetBudgetBytes|function runRegisteredSdkCleanups/);
});

test('Only unused asset services disappear, including for Standard exports',()=>{
  for (const [code,expected] of [
    ['const text="StudyVerseAssets";',false],
    ['const local=window.innerWidth;',false],
    ['const present=typeof StudyVerseAssets;',true],
    ['if(window.StudyVerseAssets) return;',true],
    ["if(window.hasOwnProperty('StudyVerseAssets')) return;",true],
    ['if(globalThis.hasOwnProperty(ctx.key)) return;',true],
    ["if(self.hasOwnProperty('Other')) return;",false],
    ['const {StudyVerseAssets:assets}=window;',true],
    ['window[key]();',true],
    ['StudyVerseAssets.getStats();',true],
  ] as const) {
    const source={...project,sourceCode:'export function renderGame(ctx){'+code+'}'};
    for (const html of [buildMultiFileSandboxSrcDoc({...source,publicItemPayload:{},token:'t'}),buildRunnableAppHtml(source)])
      assert.equal(html.includes('function __disposeUniversalAssets('),expected,code);
  }
});

test('Inline reads stay local, lazy and isolated. A readable external file keeps the broker',async t=>{
  const file={path:'image.png',mediaType:'image/png' as const,byteLength:4,sha256:'0'.repeat(64),dataBase64:'dGVzdA=='};
  const png={path:file.path,mimeType:file.mediaType,byteLength:file.byteLength};
  const external={path:'host.glb',mimeType:'model/gltf-binary',byteLength:1024};
  const sourceCode='export function renderSession(ctx){const assets=StudyVerseAssets; return assets[ctx.name];}';
  const graph=resolveModuleGraph({entryFile:project.entryFile,files:[{path:project.entryFile,content:sourceCode}]});
  const script=buildProjectAssetRuntime(graph,'"t"',[png],[file]);
  const broker=/__dispatchTx|__pendingAssetRequests|__onAssetBrokerMessage|__inflightByKey|STUDYVERSE_ASSET_CANCEL|__takeStreamCredit/;
  const inline=prepareSessionSandboxDocument({...project,sourceCode,assetManifest:[png]},'t',false,[file]);
  const mixed=prepareSessionSandboxDocument({...project,sourceCode,assetManifest:[png,external]},'t',false,[file]);
  const standard={...project,sourceCode:sourceCode.replace('renderSession','renderGame')};
  const preview=buildMultiFileSandboxSrcDoc({...standard,publicItemPayload:{},token:'t',assetManifest:[png],inlineAssets:[file]});
  const exported=buildRunnableAppHtml(standard,{manifest:[png],block:()=>'<script type="application/json">[]</script>'});
  for(const doc of [inline.html,script,preview,exported]) assert.doesNotMatch(doc,broker);
  assert.match(mixed.html,/function __dispatchTx/);
  assert.equal(mixed.assets?.length,1);
  const typed=prepareSessionSandboxDocument({...project,assetManifest:[png,external],
    sourceCode:'export function renderSession(ctx){return StudyVerseAssets.loadTexture(ctx.app,ctx.path);}'},'t',false,[file]);
  assert.doesNotMatch(typed.html,broker);
  const {api,install}=new Function('window',script+';return {api:window.StudyVerseAssets,install:__installInlineAssets};')({});
  t.after(()=>api.dispose());
  const decode=t.mock.method(Uint8Array,'fromBase64');
  install([file]);
  assert.equal(decode.mock.callCount(),0);
  (await api.readBytes(file.path)).fill(0);
  assert.equal(await api.readText(file.path),'test');
  assert.deepEqual([...await api.readRange(file.path,1,2)],[101,115]);
  const chunks=[];
  for await (const chunk of api.streamBytes(file.path,{readAhead:true})) chunks.push(...chunk);
  assert.deepEqual(chunks,[116,101,115,116]);
  await assert.rejects(api.readBytes('missing.png'),/Unknown/);
  await assert.rejects(api.readRange(file.path,2,4),/bounds/);
  await assert.rejects(api.readBytes(file.path,{signal:AbortSignal.abort()}),/abort/);
  assert.equal(decode.mock.callCount(),1);
  assert.equal(api.getStats().pendingRequests,0);

  const requests:string[]=[];
  const guest=new EventTarget();
  const parent={postMessage(request:{type:string,path:string}){
    if (request.type!=='STUDYVERSE_ASSET_REQUEST') return;
    requests.push(request.path);
    const buffer=new Uint8Array(external.byteLength).fill(42).buffer;
    const data={...request,type:'STUDYVERSE_ASSET_RESPONSE',byteLength:buffer.byteLength,buffer};
    queueMicrotask(()=>guest.dispatchEvent(Object.assign(new Event('message'),{source:parent,data})));
  }};
  const mixedScript=buildProjectAssetRuntime(graph,'"t"',[png,external],[file]);
  const remote=new Function('window','files',mixedScript+';__installInlineAssets(files);return window.StudyVerseAssets;')(
    Object.assign(guest,{parent}),[file]);
  t.after(()=>remote.dispose());
  assert.equal(await remote.readText(file.path),'test');
  assert.deepEqual(requests,[]);
  const [first,second]=await Promise.all([remote.readBytes(external.path),remote.readBytes(external.path)]);
  first.fill(0);
  assert.equal(second[0],42);
  assert.deepEqual(requests,[external.path]);
});

test('Standalone pause follows both dialogs, guest reload and launch disposal',()=>{
  const menu={open:false},defeat={open:false};
  let sync!:()=>void,disconnected=false;
  class Observer {
    constructor(fn:()=>void){sync=fn;}
    observe(){}
    disconnect(){disconnected=true;}
  }
  const doc={getElementById:(id:string)=>id==='sv-standalone-menu'?menu:null};
  const host=new Function('document','MutationObserver','return ('+guestSource(installStandalonePresentation)+')();')(doc,Observer);
  const events:unknown[]=[],clock:boolean[]=[];
  const frame=Object.assign(new EventTarget(),{contentWindow:{postMessage:(event:unknown)=>events.push(event)}});
  const disconnect=host.bind(frame,'launch',2,defeat,(paused:boolean)=>clock.push(paused));
  menu.open=true;sync();sync();
  frame.dispatchEvent(new Event('load'));
  menu.open=false;defeat.open=true;sync();
  defeat.open=false;sync();
  menu.open=true;sync();disconnect();
  frame.dispatchEvent(new Event('load'));
  assert.equal(disconnected,true);
  assert.deepEqual(events,[true,true,false,true].map(paused=>({type:'STUDYVERSE_GAME_MENU',token:'launch',version:2,paused})));
  assert.deepEqual(clock,[true,false,true]);
});
