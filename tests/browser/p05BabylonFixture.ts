import { CANONICAL_SEED_FIXTURE } from '../../src/data/seedStudySet';
import { prepareStandardStudyRuntime, SANDBOX_CSP_POLICY } from '../../src/engine/runtime/prepareRuntime';
import { createRuntimeMessageSession } from '../../src/engine/runtime/runtimeMessageGate';
import { prepareCandidateAssetBytes, type AssetBudget } from '../../src/engine/runtime/assetPreflight';
import { prepareNativeWebGlPreviewAssets } from '../../src/engine/runtime/nativeWebGlPreview';
import { createP05WebGlFixture } from './p05WebGlFixture';
import {loadLocalBabylonBundle} from '../../src/engine/runtime/localBabylonBundle';
import {buildAssetRunnableAppHtml,validateRunnableTextureApp} from '../../src/engine/runnableTextureApp';

// Real source and compiled runnable paths use the shared local engine capability.
const source=String.raw`
import * as B from '@babylonjs/core';
export function renderGame(ctx) {
  if(!B||!String(B.Engine.Version).startsWith('9.32.0'))throw Error('Unexpected Babylon.js version.');
  const canvas=document.createElement('canvas');
  canvas.style.cssText='display:block;width:100%;height:120px';
  ctx.container.append(canvas);
  const gl=canvas.getContext('webgl2',{antialias:false,preserveDrawingBuffer:true});
  if(!gl)throw Error('Babylon.js candidate requires WebGL 2.');
  const engine=new B.Engine(gl,false,{preserveDrawingBuffer:true,stencil:false});
  const scene=new B.Scene(engine);
  const camera=new B.FreeCamera('camera',new B.Vector3(0,0,-3),scene);
  camera.setTarget(B.Vector3.Zero());scene.activeCamera=camera;
  const plane=B.CreatePlane('plane',{size:2},scene);
  const material=new B.StandardMaterial('material',scene);
  material.disableLighting=true;
  material.diffuseColor=B.Color3.Black();
  material.specularColor=B.Color3.Black();
  // StandardMaterial adds the emissive texture to its base emissive color.
  // White saturates the output before readback. Black preserves the texture.
  material.emissiveColor=B.Color3.Black();
  plane.material=material;
  let texture=null,observer=null,disposed=false,submitted=false,timer=0,lastWidth=0,ready=false;
  function cleanup(report){
    if(disposed)return;
    disposed=true;
    if(timer)clearTimeout(timer);
    observer?.disconnect();
    window.removeEventListener('resize',draw);
    window.removeEventListener('message',onHost);
    window.removeEventListener('pagehide',onHide);
    scene.dispose();
    engine.dispose();
    if(report)console.log(plane.isDisposed()&&scene.isDisposed?'P05_BABYLON_DISPOSED':'P05_BABYLON_DISPOSE_FAILED');
  }
  function fail(error){cleanup(false);console.error('P05_BABYLON_FAILED: '+(error?.message||String(error)));}
  function onHide(){cleanup(false);}
  function onHost(event){if(event.source===window.parent&&event.data?.type==='P05_BABYLON_DISPOSE')cleanup(true);}
  function draw(){
    if(disposed||!ready)return;
    try{
      const w=Math.max(1,Math.min(640,Math.round(canvas.getBoundingClientRect().width)));
      if(w!==lastWidth){engine.setSize(w,120,true);lastWidth=w;}
      scene.render();
      if(!material.isReady(plane)){timer=setTimeout(draw,40);return;}
      const p=new Uint8Array(4);
      gl.readPixels(Math.floor(w/2),60,1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);
      if(gl.getError()!==gl.NO_ERROR||p[1]<100||p[1]<p[0]*1.5||p[1]<p[2]*1.2)throw Error('Babylon.js textured pixel mismatch: '+Array.from(p).join(','));
      console.log('P05_BABYLON_DRAW:'+w);
      if(!submitted){submitted=true;ctx.submit({kind:'single_choice',choiceId:ctx.item.content.options[0].id});}
    }catch(error){fail(error);}
  }
  window.addEventListener('pagehide',onHide);
  window.addEventListener('message',onHost);
  window.addEventListener('resize',draw);
  if(typeof ResizeObserver==='function'){observer=new ResizeObserver(draw);observer.observe(canvas);}
  try{
    let missing=false,parentBlocked=false,storageBlocked=false;
    try{window.StudyVerseAssets.getImageUrl('other-project.png');}catch(_){missing=true;}
    try{void window.parent.document;}catch(_){parentBlocked=true;}
    try{void window.localStorage;}catch(_){storageBlocked=true;}
    if(!missing||!parentBlocked||!storageBlocked)throw Error('Babylon.js fixture isolation failed.');
    console.log('P05_BABYLON_ISOLATION');
    fetch('data:text/plain,p05-babylon-csp-probe').then(
      ()=>fail(Error('connect-src unexpectedly allowed')),
      ()=>console.log('P05_BABYLON_CONNECT_BLOCKED'));
    texture=new B.Texture(window.StudyVerseAssets.getImageUrl('assets/texture.png'),scene,true,false,B.Texture.NEAREST_SAMPLINGMODE,()=>{ready=true;draw();},(message,error)=>fail(error||Error(message||'Texture load failed')));
    material.emissiveTexture=texture;
  }catch(error){fail(error);}
  return ()=>cleanup(false);
}
`;

export function createP05BabylonTextureFixture(){return {...createP05WebGlFixture(),id:'p05_babylon_texture',name:'Babylon.js texture verification',source_code:source,files:[{path:'src/main.js',content:source}]};}

function check(condition:unknown,message:string):asserts condition{if(!condition)throw Error(message);}

export async function verifyBabylonFixture(stage:HTMLElement,png:Uint8Array,budget:AssetBudget){
  check(import.meta.env.DEV,'Babylon.js candidate is development-only.');
  const babylonBundle=await loadLocalBabylonBundle();
  const item=CANONICAL_SEED_FIXTURE.items.find(i=>i.item_type==='multiple_choice');
  check(item&&item.item_type==='multiple_choice','Babylon.js sample missing.');
  const choiceId=item.content.options[0].id;
  const module={...createP05WebGlFixture(),id:'p05_babylon_candidate',name:'Babylon.js candidate',source_code:source,files:[{path:'src/main.js',content:source}]};
  const assets=await prepareCandidateAssetBytes([{path:'assets/texture.png',bytes:png}],[],budget);
  const textures=await prepareNativeWebGlPreviewAssets(module,assets,{assets:budget,maxDimension:64,maxTotalPixels:4096,maxDocumentBytes:2*1024*1024});
  const result=prepareStandardStudyRuntime({module,item,purpose:'preview',checkMode:'review_at_end',nativeWebGlPreview:textures,babylonBundle});
  check(result.ok&&result.prepared.transport==='source_html','Candidate source compilation failed.');
  check(!result.prepared.context.allowPersistence,'Preview persistence must be disabled.');
  const html=result.prepared.srcDoc;
  check(html.indexOf(SANDBOX_CSP_POLICY)<html.indexOf('StudyVerseBabylonModule')&&html.includes('__builtin:@babylonjs/core'),'Babylon.js compiler lost its early CSP.');
  check(new TextEncoder().encode(html).byteLength<=2*1024*1024,'Babylon.js source document exceeds 2 MiB.');
  const runnable=await buildAssetRunnableAppHtml({name:module.name,framework:'vanilla',supportedType:'multiple_choice',files:module.files,entryFile:module.entry_file,sourceCode:source,babylonBundle},assets);
  await validateRunnableTextureApp(runnable);
  const installed={...module,installed:true,is_compiled_app:true,compiled_html:runnable,source_code:'',files:undefined,entry_file:undefined};
  const compiled=prepareStandardStudyRuntime({module:installed,item,purpose:'practice',checkMode:'review_at_end'});
  check(compiled.ok&&compiled.prepared.transport==='compiled_html'&&compiled.prepared.srcDoc.includes('StudyVerseBabylonModule'),'Compiled Babylon.js runtime preparation failed.');
  await verifyDocument(stage,result.prepared.context,html,item,choiceId);
  await verifyDocument(stage,compiled.prepared.context,compiled.prepared.srcDoc,item,choiceId);
}

async function verifyDocument(stage:HTMLElement,context:import('../../src/engine/runtime/runtimeTypes').RuntimeContext,html:string,item:typeof CANONICAL_SEED_FIXTURE.items[number],choiceId:string){
  const frame=document.createElement('iframe');
  frame.title='Disposable Babylon.js verification';
  frame.setAttribute('sandbox','allow-scripts');
  frame.referrerPolicy='no-referrer';
  frame.style.cssText='width:420px;height:220px';
  const session=createRuntimeMessageSession({context,item,initialPhase:'mounted'});
  await new Promise<void>((resolve,reject)=>{
    let draw='',resized=false,isolated=false,blocked=false,submitted=false,disposal=false,finished=false;
    const timeout=window.setTimeout(()=>finish(Error('Babylon.js candidate timed out.')),18000);
    function finish(error?:Error){
      if(finished)return;
      finished=true;window.clearTimeout(timeout);window.removeEventListener('message',onMessage);
      session.dispose();frame.remove();
      if(error)reject(error);else resolve();
    }
    function onMessage(event:MessageEvent){
      const decision=session.handleMessage({source:event.source,expectedSource:frame.contentWindow,data:event.data});
      if(!decision.accepted)return;
      if(decision.kind==='error'){finish(Error(decision.message));return;}
      if(decision.kind==='submit'){
        if(decision.answer.kind!=='single_choice'||decision.answer.choiceId!==choiceId){finish(Error('Unexpected Babylon.js sample answer.'));return;}
        submitted=true;
      }
      if(decision.kind==='console'){
        const value=decision.text;
        if(value.startsWith('P05_BABYLON_FAILED')||value==='P05_BABYLON_DISPOSE_FAILED'){finish(Error(value));return;}
        if(value.startsWith('P05_BABYLON_DRAW:')){
          if(!draw){draw=value;frame.style.width='250px';}
          else if(draw!==value)resized=true;
        }
        if(value==='P05_BABYLON_ISOLATION')isolated=true;
        if(value==='P05_BABYLON_CONNECT_BLOCKED')blocked=true;
        if(value==='P05_BABYLON_DISPOSED'&&disposal){finish();return;}
      }
      if(draw&&resized&&isolated&&blocked&&submitted&&!disposal){
        disposal=true;frame.contentWindow?.postMessage({type:'P05_BABYLON_DISPOSE'},'*');
      }
    }
    window.addEventListener('message',onMessage);
    frame.addEventListener('load',()=>session.markActive());
    frame.srcdoc=html;stage.appendChild(frame);
  });
}
