import {HAZARD_RULES} from '../gameplay/arena-hazards.js';
import {loadActors} from '../native-actors.js';
import {loadPairs} from './asset-stream.js';
import {SoundManager,AnimComponentSystem,RenderHandler,Frustum,Mat4} from 'playcanvas';
import {reportGraphicsDiagnostic} from 'studyverse/sdk';
import {openStage} from '../platform-display.js';
import {createCrowd} from './crowd.js';
import {createPoseWork} from './pose-work.js';
import {createCrystalPresentation} from './crystal-visuals.js';
import {createAssetPresentation} from './asset-scene.js';
import {createTempleScene,stageEffects} from './temple.js';

// The tower launches one projectile per interval. Reserve the live overlap,
// not the safety limit. The pool still grows if a future attack requires it.
const towerShots=Math.min(HAZARD_RULES.maxOrbs,Math.ceil(HAZARD_RULES.orbLife/HAZARD_RULES.orbEvery));

export async function createArenaBackend({canvas,layout,assets,signal,camera,quality,availability,labels}){
  let closed=false,failed=false,temple,poses,crystals,actors,crowd;
  function status(ok,message,recovering=false){
    if(!ok)labels.hide();
    if(!ok&&!recovering)failed=true;
    poses?.reset();
    availability(ok,message,recovering);
  }
  const stage=await openStage(canvas,signal,status,{createAudio:()=>new SoundManager(),systems:[AnimComponentSystem],handlers:[RenderHandler]});
  quality.connect(stage.clock.getStats);
  const presentation=createAssetPresentation(assets.meshes);
  const frustum=new Frustum(),projection=new Mat4(),matrix=new Mat4();
  function dispose(){
    if(closed)return;
    closed=true;signal.removeEventListener('abort',dispose);
    labels.clear();crystals?.clear();poses?.dispose();crowd?.dispose();temple?.dispose();stage.dispose();
  }
  try{
    if(signal.aborted)throw Error('Cancelled');
    crystals=createCrystalPresentation(assets.meshes);
    poses=createPoseWork(assets.meshes);
    const low=stage.size.lowPower||quality.config().shadow===0;
    actors=await loadActors(stage.app,signal,[['hero',2.3,true],['golem',2,true]],loadPairs,low);
    temple=createTempleScene(stage.app,assets,actors,layout,low);
    signal.addEventListener('abort',dispose,{once:true});
  }catch(error){dispose();throw error;}
  async function prepare(view){
    draw(view,true);
    if(failed||closed)return;
    await stage.warm(signal,()=>draw(view));
  }
  function draw(view,warm=false){
    if(closed||failed)return;
    try{
      const now=performance.now(),config=quality.config(),size=stage.prepare(config);
      if(!size)return;
      const low=size.lowPower||config.shadow===0;
      if(view.layout!==layout){
        layout=view.layout;temple.rebuild(layout,low);crystals.clear();poses.reset();
      }
      const frame=camera.frame(view,size.width,size.height);
      const visuals=crystals.frame(view,frame.reduced);
      const commands=presentation.frame(view,frame.reduced,visuals,low);
      if(warm)stageEffects(commands,assets.meshes,frame.reduced,towerShots);
      stage.render(frame.eye,frame.target);
      if(size.compact&&view.crystals.length>=8&&!crowd)crowd=createCrowd(stage.app,actors,view.crystals.length);
      // Batch culling needs the new camera before the renderer updates its
      // frustum. Keep offscreen holders in the shadow pass when it is enabled.
      const cullHolders=view.holders?.length&&!size.shadow&&!warm;
      if(crowd||cullHolders){
        const lens=stage.camera;
        projection.setPerspective(lens.fov,size.width/size.height,lens.nearClip,lens.farClip);
        frustum.setFromMat4(matrix.mul2(projection,lens.viewMatrix));
      }
      crowd?.submit(commands,view,stage.camera,size,warm,frustum);
      poses.prepare(commands);
      temple.submit(commands,size.contacts,frame,size.height,config.lod,low,cullHolders?frustum:null);
      if(warm&&!low){
        // A dash can switch several golems between near and far geometry.
        // Bound the spare rigs for questions with up to 100 choices.
        const count=Math.min(8,view.crystals.length);
        actors.prepareRoster({golem:count,golemLow:count});
      }
      if(warm)return;
      labels.update(view,visuals,stage.camera,size.cssWidth,size.cssHeight);
      quality.record(size,stage.kind,performance.now()-now,view.presentation);
    }catch(error){
      if(warm)throw error;
      status(false,'The arena could not be drawn. Reopen the game.');
      reportGraphicsDiagnostic({code:'runtime_interrupted',stage:'render',severity:'error',rendererKind:stage.kind});
    }
  }
  return {app:stage.app,clock:stage.clock,size:stage.size,prepare,draw,dispose};
}
