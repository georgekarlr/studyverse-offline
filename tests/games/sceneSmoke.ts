import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {NullGraphicsDevice} from 'playcanvas';
import type {CompiledMultiFileRuntime} from '../../src/engine/multiFileBundler';
import type {AssetDescriptorEntry} from '../../src/engine/runtime/assets/scopedAssetBroker';
import {buildGuestCleanupHostScript,buildGuestModuleLoaderScript} from '../../src/engine/runtime/universal/sandboxBootstrap';

// Run the linked modules with their actual SDK, native app and local assets.
// The null device exercises scene submission without rasterizing pixels.
type Module = (path:string)=>any;
function canvasStub(){
  return Object.assign(new EventTarget(),{
    id:'scene',style:{},clientWidth:640,clientHeight:360,width:640,height:360,
    getBoundingClientRect:()=>({width:640,height:360,left:0,top:0}),remove(){},
  });
}
class Artwork {
  onload?:()=>void;
  complete=false;
  naturalWidth=32;
  naturalHeight=32;
  set src(value:string){
    if (value) {this.complete=true;queueMicrotask(()=>this.onload?.());}
  }
}

async function openScene(game:string,mod:Module,canvas:ReturnType<typeof canvasStub>,signal:AbortSignal){
  const fail=(error:unknown)=>{throw error;};
  if (game==='breakwater-rush') {
    const runner=mod('simulation').runner(mod('course').routeFor(0));
    const scene=await mod('scene').createScene(canvas,signal,fail,()=>{});
    await scene.prepare(runner);
    return {app:scene.app,draw:()=>scene.draw(runner,1/60),dispose:scene.dispose};
  }
  if (game==='crystal-boss-arena') {
    const encounter=mod('session/encounter-state').createEncounter();
    const duel=mod('gameplay/duel').createDuel(encounter,()=>{});
    const assets=await mod('rendering/asset-loader').loadArenaAssets(signal);
    const scene=await mod('rendering/playcanvas-scene').createPlayCanvasScene({
      assets,canvas:{append(){}},layout:duel.layout,signal,onAvailability(){},onFailure:fail,
    });
    return {app:scene.app,draw:()=>scene.draw(duel.view()),dispose:scene.dispose};
  }
  if (game==='crystal-arena') {
    const options=[{id:'x',text:'one'},{id:'y',text:'two'}];
    const question=mod('main').renderGame ? {options} : mod('questions/mode-registry').createQuestionMode({
      item_type:'multiple_choice',content:{question:'Test',options},
    });
    const state=mod('arena-state').createArenaState(question);
    const assets=await mod('rendering/asset-loader').loadArenaAssets(signal);
    const scene=await mod('rendering/arena-backend').createArenaBackend({
      canvas,assets,layout:state.layout,signal,availability(ok:boolean,message:string){assert.ok(ok,message);},
      camera:mod('rendering/camera').createArenaCamera(),quality:mod('rendering/graphics-quality').createGraphicsQuality(),
      labels:{clear(){},update(){},hide(){}},
    });
    return {app:scene.app,clock:scene.clock,draw(){state.step(1/60);scene.draw(state.view());},
      dispose(){scene.dispose();assets.dispose();}};
  }
  if (game==='boss-arena') {
    const stage=await mod('scene').openArena(canvas,fail,()=>{},signal);
    const assets=await mod('arena-asset-store').loadArenaAssets(stage.app,signal);
    const scene=mod('scene').createScene(stage,assets);
    const player={x:0,z:3.8,heading:Math.PI},boss={x:0,z:-1.8,heading:0};
    const skills=mod('arena-skills').createArenaSkills({player,boss});
    const motion=mod('arena-motion').createArenaMotion({player,boss});
    const camera=mod('arena-camera').createArenaCamera();
    const encounter=mod('encounter-state').createEncounter();
    let t=0;
    return {app:stage.app,clock:stage.clock,draw(){
      t+=1/60;
      scene.render({...motion.view(),...skills.view(),player,boss,t,presentationDt:1/60,
        camera:camera.view(),reducedMotion:false,victory:0},encounter.view());
    },dispose(){scene.dispose();assets.dispose();}};
  }
  const stage=await mod('platform-display').openStage(canvas,signal,()=>{},{zUp:true});
  const assets=await mod('study-assets').loadStudyAssets(stage.app,signal,()=>{});
  const batches=mod('playcanvas-batches').createBatches(stage.app,assets);
  const matrix=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
  return {app:stage.app,clock:stage.clock,draw(){
    const view=stage.prepare({scale:1,pixels:500000,shadow:'low'});
    batches.begin(matrix,{detail:'low'},view);
    batches.model(0,0,0,1,1,1,['#a3433c','#010a21','#baa041'],0,Object.keys(assets.base)[0]);
    assert.ok(batches.flush().triangles>0);
    stage.render(matrix,'#ababab');
  },dispose(){batches.dispose();stage.dispose();assets.dispose?.();}};
}

export async function checkScene(root:string,folder:string,compiled:CompiledMultiFileRuntime,
  assetSource:string,manifest:AssetDescriptorEntry[]){
  const files=manifest.map(entry=>({...entry,mediaType:entry.mimeType,
    dataBase64:readFileSync(join(root,folder,entry.path)).toString('base64')}));
  const win=Object.assign(new EventTarget(),{devicePixelRatio:1,parent:{},name:'',matchMedia:()=>({matches:false})});
  const canvas=canvasStub();
  const doc=Object.assign(new EventTarget(),{hidden:false,getElementById:()=>({textContent:''}),createElement:()=>canvas});
  const bootstrap=buildGuestCleanupHostScript(true)+assetSource+';__installInlineAssets(files);'+
    buildGuestModuleLoaderScript(compiled.moduleFactories)+';return {load,cache,runRegisteredSdkCleanups};';
  const guest=new Function('window','document','navigator','Image','files',bootstrap)(
    win,doc,{hardwareConcurrency:4},Artwork,files);
  const pc=guest.load('__builtin:playcanvas');
  const device=new NullGraphicsDevice(canvas);
  Object.defineProperty(device,'deviceType',{value:'webgl2'});
  guest.cache['__builtin:playcanvas'].exports={...pc,createGraphicsDevice:async()=>device};
  const controller=new AbortController();
  try {
    const entry=guest.load(compiled.entryModuleId);
    assert.equal(typeof entry[folder.startsWith('study-session-games/')?'renderSession':'renderGame'],'function');
    const prefix=compiled.entryModuleId.slice(0,-'main.js'.length);
    const game=folder.split('/')[1].replace(/-3d-playcanvas$/,'');
    const scene=await openScene(game,path=>guest.load(prefix+path+'.js'),canvas,controller.signal);
    const {app,draw}=scene;
    function suspend(suspended:boolean) {
      win.dispatchEvent(Object.assign(new Event('message'),{
        source:win.parent,data:{type:'STUDYVERSE_GRAPHICS_PRESET',mode:'auto',suspended},
        ports:[{postMessage(){},close(){}}],
      }));
    }
    let updates=0,frames=0;
    const clock=scene.clock??guest.load('__builtin:studyverse/sdk').createLoop(()=>{updates++;draw();});
    try {
      assert.equal(app.autoRender,false);
      app.on('postrender',()=>frames++);
      if (scene.clock) clock.start((now:number,due:boolean)=>{updates++;if(due)draw();});
      else clock.start(app);
      for (let i=1;i<=5;i++) app.tick(i*1000/60);
      assert.deepEqual([updates,frames],[5,5]);
      const actor=game==='breakwater-rush'?app.root.findComponent('anim'):null;
      if (game==='breakwater-rush') assert.ok(actor?.playing);
      suspend(true);
      app.tick(100);
      assert.deepEqual([updates,frames],[5,5]);
      if (actor) assert.equal(actor.playing,false);
      suspend(false);
      app.tick(120);
      assert.deepEqual([updates,frames],[6,6]);
      if (actor) assert.equal(actor.playing,true);
      clock.stop();
      app.tick(140);
      assert.deepEqual([updates,frames],[6,6]);
    } finally {
      if (!scene.clock) clock.dispose();
      scene.dispose();
    }
    assert.ok(!app.graphicsDevice);
  } finally {
    controller.abort();
    guest.runRegisteredSdkCleanups();
  }
}
