import { CANONICAL_SEED_FIXTURE } from '../../src/data/seedStudySet';
import { prepareStandardStudyRuntime, SANDBOX_CSP_POLICY } from '../../src/engine/runtime/prepareRuntime';
import { createRuntimeMessageSession } from '../../src/engine/runtime/runtimeMessageGate';
import { prepareCandidateAssetBytes, type AssetBudget } from '../../src/engine/runtime/assetPreflight';
import { prepareNativeWebGlPreviewAssets } from '../../src/engine/runtime/nativeWebGlPreview';
import { createP05WebGlFixture } from './p05WebGlFixture';
import {loadLocalThreeBundle} from '../../src/engine/runtime/localThreeBundle';
import {buildAssetRunnableAppHtml,validateRunnableTextureApp} from '../../src/engine/runnableTextureApp';

// Disposable fixture exercises the real shared compiler and local bundle loader.
const source = String.raw`
import * as T from 'three';
export function renderGame(ctx) {
  if(!T||T.REVISION!=='183')throw Error('Unexpected Three.js revision.');
  const canvas=document.createElement('canvas');
  canvas.style.cssText='display:block;width:100%;height:120px';
  ctx.container.append(canvas);
  const gl=canvas.getContext('webgl2',{antialias:false,preserveDrawingBuffer:true});
  if(!gl)throw Error('Three.js requires WebGL 2.');
  const renderer=new T.WebGLRenderer({canvas,context:gl,antialias:false,preserveDrawingBuffer:true});
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(50,1,.1,100);
  camera.position.z=3;
  const geometry=new T.PlaneGeometry(2,2);
  let texture=null,material=null,mesh=null,disposed=false,observer=null;
  let submitted=false;
  function cleanup(report){
    if(disposed)return;
    disposed=true;
    if(observer)observer.disconnect();
    window.removeEventListener('resize',draw);
    window.removeEventListener('message',onHost);
    window.removeEventListener('pagehide',onHide);
    if(mesh)scene.remove(mesh);
    const before=renderer.info.memory;
    const geometries=before.geometries,textures=before.textures;
    if(texture)texture.dispose();
    if(material)material.dispose();
    geometry.dispose();
    const released=geometries>0&&textures>0&&before.geometries<geometries&&before.textures<textures;
    renderer.dispose();
    renderer.forceContextLoss();
    if(report)console.log(released?'P05_THREE_DISPOSED':'P05_THREE_DISPOSE_FAILED');
  }
  function onHide(){cleanup(false);}
  function onHost(event){
    if(event.source===window.parent&&event.data&&event.data.type==='P05_THREE_DISPOSE')cleanup(true);
  }
  function draw(){
    if(disposed||!mesh)return;
    try{
      const w=Math.max(1,Math.min(640,Math.round(canvas.getBoundingClientRect().width)));
      const h=120;
      renderer.setSize(w,h,false);
      camera.aspect=w/h;camera.updateProjectionMatrix();
      renderer.render(scene,camera);
      const p=new Uint8Array(4);
      gl.readPixels(Math.floor(w/2),Math.floor(h/2),1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);
      if(gl.getError()!==gl.NO_ERROR||p[1]<100||p[1]<p[0]*1.5||p[1]<p[2]*1.2)throw Error('Three.js textured pixel mismatch.');
      console.log('P05_THREE_DRAW:'+w);
      if(!submitted){submitted=true;ctx.submit({kind:'single_choice',choiceId:ctx.item.content.options[0].id});}
    }catch(error){cleanup(false);console.error('P05_THREE_FAILED: '+error.message);}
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
    if(!missing||!parentBlocked||!storageBlocked)throw Error('Three.js fixture isolation failed.');
    console.log('P05_THREE_ISOLATION');
    fetch('data:text/plain,p05-three-csp-probe').then(
      function(){console.error('P05_THREE_FAILED: connect-src unexpectedly allowed');},
      function(){console.log('P05_THREE_CONNECT_BLOCKED');}
    );
    texture=new T.TextureLoader().load(window.StudyVerseAssets.getImageUrl('assets/texture.png'),function(loaded){
      if(disposed){loaded.dispose();return;}
      try{
        loaded.colorSpace=T.SRGBColorSpace;
        loaded.minFilter=T.NearestFilter;loaded.magFilter=T.NearestFilter;
        loaded.generateMipmaps=false;
        material=new T.MeshBasicMaterial({map:loaded});
        mesh=new T.Mesh(geometry,material);scene.add(mesh);draw();
      }catch(error){cleanup(false);console.error('P05_THREE_FAILED: '+error.message);}
    },undefined,function(){cleanup(false);console.error('P05_THREE_FAILED: texture load');});
  }catch(error){cleanup(false);throw error;}
}
`;

export function createP05ThreeTextureFixture(){return {...createP05WebGlFixture(),id:'p05_three_texture',name:'Three.js texture verification',source_code:source,files:[{path:'src/main.js',content:source}]};}

function check(condition:unknown,message:string):asserts condition {if(!condition)throw Error(message);}

export async function verifyThreeFixture(stage:HTMLElement,png:Uint8Array,budget:AssetBudget){
  check(import.meta.env.DEV,'Three.js probe is development-only.');
  const threeBundle=await loadLocalThreeBundle();
  const item=CANONICAL_SEED_FIXTURE.items.find(i=>i.item_type==='multiple_choice');
  check(item&&item.item_type==='multiple_choice','Three.js sample missing.');
  const choiceId=item.content.options[0].id;
  const module={...createP05WebGlFixture(),id:'p05_three_fixture',name:'Three.js verification',source_code:source,files:[{path:'src/main.js',content:source}]};
  const assets=await prepareCandidateAssetBytes([{path:'assets/texture.png',bytes:png}],[],budget);
  const textures=await prepareNativeWebGlPreviewAssets(module,assets,{assets:budget,maxDimension:64,maxTotalPixels:4096,maxDocumentBytes:2*1024*1024});
  const result=prepareStandardStudyRuntime({module,item,purpose:'preview',checkMode:'review_at_end',nativeWebGlPreview:textures,threeBundle});
  check(result.ok&&result.prepared.transport==='source_html','Three.js fixture compile failed.');
  const runtime=result.prepared;
  check(!runtime.context.allowPersistence,'Preview unexpectedly allows persistence.');
  const html=runtime.srcDoc;
  check(html.indexOf('Content-Security-Policy')<html.indexOf('StudyVerseThreeModule')&&html.includes('__builtin:three'),'Three.js compiler lost the early sandbox policy.');
  check(new TextEncoder().encode(html).length<=2*1024*1024,'Three.js test document exceeds its byte budget.');
  const runnable=await buildAssetRunnableAppHtml({name:module.name,framework:'vanilla',supportedType:'multiple_choice',sourceCode:source,files:module.files,entryFile:module.entry_file,threeBundle},assets);
  await validateRunnableTextureApp(runnable);
  const installed={...module,installed:true,is_compiled_app:true,compiled_html:runnable,source_code:'',files:undefined,entry_file:undefined};
  const compiled=prepareStandardStudyRuntime({module:installed,item,purpose:'practice',checkMode:'review_at_end'});
  check(compiled.ok&&compiled.prepared.transport==='compiled_html'&&compiled.prepared.srcDoc.includes('StudyVerseThreeModule'),'Compiled Three.js runnable preparation failed.');
  // Run both actual source and compiled documents through the same host gate.
  await verifyDocument(stage,runtime.context,html,item,choiceId);
  await verifyDocument(stage,compiled.prepared.context,compiled.prepared.srcDoc,item,choiceId);
}

async function verifyDocument(stage:HTMLElement,context:import('../../src/engine/runtime/runtimeTypes').RuntimeContext,html:string,item:typeof CANONICAL_SEED_FIXTURE.items[number],choiceId:string){
  const frame=document.createElement('iframe');
  frame.title='Disposable Three.js verification';
  frame.setAttribute('sandbox','allow-scripts');
  frame.referrerPolicy='no-referrer';
  frame.style.cssText='width:420px;height:220px';
  const session=createRuntimeMessageSession({context,item,initialPhase:'mounted'});
  await new Promise<void>((resolve,reject)=>{
    let draw='',resized=false,isolated=false,blocked=false,submitted=false,disposal=false,finished=false;
    const timeout=window.setTimeout(()=>finish(Error('Three.js fixture timed out.')),15000);
    function finish(error?:Error){
      if(finished)return;
      finished=true;window.clearTimeout(timeout);
      window.removeEventListener('message',onMessage);
      session.dispose();frame.remove();
      if(error)reject(error);else resolve();
    }
    function onMessage(event:MessageEvent){
      const decision=session.handleMessage({source:event.source,expectedSource:frame.contentWindow,data:event.data});
      if(!decision.accepted)return;
      if(decision.kind==='error'){finish(Error(decision.message));return;}
      if(decision.kind==='submit'){
        if(decision.answer.kind!=='single_choice'||decision.answer.choiceId!==choiceId){finish(Error('Unexpected Three.js sample response.'));return;}
        submitted=true;
      }
      if(decision.kind==='console'){
        const value=decision.text;
        if(value.startsWith('P05_THREE_FAILED')||value==='P05_THREE_DISPOSE_FAILED'){finish(Error(value));return;}
        if(value.startsWith('P05_THREE_DRAW:')){
          if(!draw){draw=value;frame.style.width='250px';}
          else if(draw!==value)resized=true;
        }
        if(value==='P05_THREE_ISOLATION')isolated=true;
        if(value==='P05_THREE_CONNECT_BLOCKED')blocked=true;
        if(value==='P05_THREE_DISPOSED'&&disposal){finish();return;}
      }
      if(draw&&resized&&isolated&&blocked&&submitted&&!disposal){
        disposal=true;frame.contentWindow?.postMessage({type:'P05_THREE_DISPOSE'},'*');
      }
    }
    window.addEventListener('message',onMessage);
    frame.addEventListener('load',()=>session.markActive());
    frame.srcdoc=html;stage.appendChild(frame);
  });
}
