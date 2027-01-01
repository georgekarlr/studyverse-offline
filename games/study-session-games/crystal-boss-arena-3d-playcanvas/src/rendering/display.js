import {Color,Entity} from 'playcanvas';

import {createSurface} from '../surface.js';

export function createDisplay(app,camera){
  const light=new Entity('Temple sunlight',app);
  light.addComponent('light',{type:'directional',color:new Color(1,.96,.89),intensity:1.12,
    shadowDistance:42,shadowBias:.12,normalOffsetBias:.035});
  light.setLocalEulerAngles(25,0,28);
  app.root.addChild(light);
  app.scene.ambientLight.set(.57,.62,.71);
  let contacts=true;
  const surface=createSurface(app,camera,{maxDpr:1.6,pixels:2073600,
    shadows(level,lowPower){
      contacts=level!=='off';
      light.light.castShadows=!!level&&contacts&&!(lowPower&&level==='low');
      if(light.light.castShadows)light.light.shadowResolution=level==='low'?512:level==='medium'?1024:1536;
    }});
  return {get contacts(){return contacts;},dispose:surface.dispose};
}
