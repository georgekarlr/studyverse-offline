import {SoundManager} from 'playcanvas';
import {reportGraphicsDiagnostic} from 'studyverse/sdk';
import {openStage} from '../platform-display.js';
import {createPoseWork} from './pose-work.js';
import {createCrystalPresentation} from './crystal-visuals.js';
import {createAssetPresentation} from './asset-scene.js';
import {createTempleScene} from './temple.js';

export async function createArenaBackend({canvas,layout,assets,signal,camera,quality,availability,labels}){
  let closed=false,failed=false,temple,poses,crystals;
  function status(ok,message,recovering=false){
    if(!ok)labels.hide();
    if(!ok&&!recovering)failed=true;
    poses?.reset();
    availability(ok,message,recovering);
  }
  const stage=await openStage(canvas,signal,status,{createAudio:()=>new SoundManager()});
  quality.connect(stage.clock.getStats);
  const presentation=createAssetPresentation(assets.meshes);
  function dispose(){
    if(closed)return;
    closed=true;signal.removeEventListener('abort',dispose);
    labels.clear();crystals?.clear();poses?.dispose();temple?.dispose();stage.dispose();
  }
  try{
    if(signal.aborted)throw Error('Cancelled');
    crystals=createCrystalPresentation(assets.meshes);
    poses=createPoseWork(assets.meshes);
    temple=createTempleScene(stage.app,assets,layout);
    signal.addEventListener('abort',dispose,{once:true});
  }catch(error){dispose();throw error;}
  function draw(view){
    if(closed||failed)return;
    try{
      const now=performance.now(),config=quality.config(),size=stage.prepare(config);
      if(!size)return;
      if(view.layout!==layout){
        layout=view.layout;temple.rebuild(layout);crystals.clear();poses.reset();
      }
      const frame=camera.frame(view,size.width,size.height);
      const visuals=crystals.frame(view,frame.reduced);
      const commands=presentation.frame(view,frame.reduced,visuals,size.lowPower);
      poses.prepare(commands);
      temple.submit(commands,size.contacts);
      stage.render(frame.eye,frame.target);
      labels.update(view,visuals,stage.camera,size.cssWidth,size.cssHeight);
      quality.record(size,stage.kind,performance.now()-now,view.presentation);
    }catch{
      status(false,'The arena could not be drawn. Reopen the game.');
      reportGraphicsDiagnostic({code:'runtime_interrupted',stage:'render',severity:'error',rendererKind:stage.kind});
    }
  }
  return {app:stage.app,clock:stage.clock,size:stage.size,draw,dispose};
}
