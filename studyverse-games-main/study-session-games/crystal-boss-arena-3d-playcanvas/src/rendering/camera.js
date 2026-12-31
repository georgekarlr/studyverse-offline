import {Entity,Color,Vec3} from 'playcanvas';

export function createArenaCamera(app){
  const node=new Entity('Duel camera',app);
  node.addComponent('camera',{reverseZ:app.graphicsDevice.isWebGPU,clearColor:new Color(.07,.11,.16),fov:60,nearClip:.1,farClip:512});
  app.root.addChild(node);
  const boss=new Vec3(),center=new Vec3(),worldEdge=new Vec3(),edge=new Vec3();
  let x=0,z=1,distance=0,last=null;
  function frame(view,width,height){
    const a=view.player,b=view.boss,aspect=Math.max(.25,width/height);
    const dt=last===null?0:Math.min(.1,Math.max(0,view.elapsed-last));
    const follow=last===null?1:1-Math.exp(-dt*9);
    last=view.elapsed;
    x+=((a.x+b.x)*.5-x)*follow;
    z+=((a.z+b.z)*.5-1.55-z)*follow;
    const fit=Math.max(12.1,Math.abs(a.z-b.z)*1.15+7,(Math.abs(a.x-b.x)+5.25)/aspect);
    distance=distance<fit?fit:distance+(fit-distance)*follow*.4;
    node.setPosition(x,distance*.86,z+distance*.66);
    node.lookAt(x,.82,z);
    boss.set(b.x,1.58,b.z);
    return dt;
  }
  function hitsWarden(clientX,clientY){
    const device=app.graphicsDevice;
    device.updateClientRect();
    const rect=device.canvas.getBoundingClientRect();
    if(!rect.width||!rect.height)return false;
    node.camera.worldToScreen(boss,center);
    node.camera.worldToScreen(worldEdge.set(boss.x+1.48,boss.y,boss.z),edge);
    const radius=Math.abs(edge.x-center.x);
    const dx=(clientX-rect.left-center.x)/Math.max(23,radius);
    const dy=(clientY-rect.top-center.y)/Math.max(23,radius*1.28);
    return dx*dx+dy*dy<=1;
  }
  return {component:node.camera,frame,hitsWarden,resetClock(){last=null;}};
}
