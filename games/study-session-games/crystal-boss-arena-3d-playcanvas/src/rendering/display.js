import {Color,Entity} from 'playcanvas';

import {createSurface} from '../surface.js';

export function createDisplay(app,camera,options){
  const light=new Entity('Temple sunlight',app);
  light.addComponent('light',{type:'directional',color:new Color(1,.96,.89),intensity:1.12,
    shadowDistance:42,shadowBias:.12,normalOffsetBias:.035});
  light.setLocalEulerAngles(25,0,28);
  app.root.addChild(light);
  app.scene.ambientLight.set(.57,.62,.71);
  let contacts=true;
  const surface=createSurface(app,camera,{
    ...options,maxDpr:1.6,pixels:2073600,
    shadows(level){
      contacts=level!=='off';
      // Automatic load relief selects Low. It must never allocate a
      // shadow map or recompile the lit materials in the middle of a fight.
      light.light.castShadows=level==='medium'||level==='high';
      if(light.light.castShadows)light.light.shadowResolution=level==='medium'?1024:1536;
    }});
  return {get shadows(){return light.light.castShadows;},get contacts(){return contacts;},prepare:surface.prepare,dispose:surface.dispose};
}
