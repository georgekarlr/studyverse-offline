/** Guest-only source, inserted inside the existing opaque session iframe.
 * No host state, grading, or storage capability is added by this adapter. */
export const SESSION_CANVAS_GUEST_SOURCE=String.raw`
function createSessionCanvas(container,report){
  const canvas=document.createElement('canvas');
  canvas.style.cssText='width:100%;height:clamp(160px,45vh,360px);display:block;touch-action:none';
  canvas.tabIndex=0;
  canvas.setAttribute('aria-label','Game canvas');
  container.append(canvas);
  const g=canvas.getContext('2d');
  if(!g){canvas.remove();throw Error('Canvas 2D is unavailable.');}
  const frameListeners=new Set(),pointerListeners=new Set(),keyListeners=new Set(),resizeListeners=new Set();
  let disposed=false,raf=0,observer=null,viewport=null,last=null,elapsed=0;
  const invoke=(set,args)=>{
    for(const fn of [...set]){
      if(disposed)break;
      try{fn(...args);}catch(error){dispose();report(error);break;}
    }
  };
  function register(set,fn){
    if(disposed||typeof fn!=='function')throw Error('Invalid canvas callback.');
    set.add(fn);
    return ()=>set.delete(fn);
  }
  function getViewport(){return {...viewport};}
  function resize(){
    if(disposed)return;
    const rect=canvas.getBoundingClientRect();
    const width=Math.max(1,Math.min(16384,rect.width||1));
    const height=Math.max(1,Math.min(16384,rect.height||1));
    const dpr=Math.max(1,Math.min(3,window.devicePixelRatio||1));
    // At most 4096 per side and 4,194,304 backing pixels.
    const scale=Math.min(dpr,4096/width,4096/height,Math.sqrt(4194304/(width*height)));
    const pixelWidth=Math.max(1,Math.floor(width*scale));
    const pixelHeight=Math.max(1,Math.floor(height*scale));
    const changed=!viewport||viewport.width!==width||viewport.height!==height||viewport.pixelWidth!==pixelWidth||viewport.pixelHeight!==pixelHeight;
    if(!changed)return;
    if(canvas.width!==pixelWidth)canvas.width=pixelWidth;
    if(canvas.height!==pixelHeight)canvas.height=pixelHeight;
    viewport={width,height,pixelWidth,pixelHeight,scaleX:pixelWidth/width,scaleY:pixelHeight/height};
    g.setTransform(viewport.scaleX,0,0,viewport.scaleY,0,0);
    invoke(resizeListeners,[getViewport()]);
  }
  function pointer(e){
    if(disposed)return;
    const r=canvas.getBoundingClientRect();
    if(e.type==='pointerdown')canvas.focus({preventScroll:true});
    invoke(pointerListeners,[e.clientX-r.left,e.clientY-r.top,{
      type:e.type,pointerId:e.pointerId,pointerType:e.pointerType,buttons:e.buttons,primary:e.isPrimary
    }]);
  }
  function key(e){
    if(disposed)return;
    invoke(keyListeners,[e.key,{pressed:e.type==='keydown',repeat:e.repeat}]);
  }
  function loop(now){
    if(disposed)return;
    if(!container.contains(canvas)){dispose();report(Error('The session canvas was removed.'));return;}
    resize();
    if(disposed)return;
    const dt=last===null?0:Math.max(0,Math.min(.05,(now-last)/1000));
    last=now;elapsed+=dt;
    invoke(frameListeners,[dt,elapsed]);
    if(!disposed)raf=requestAnimationFrame(loop);
  }
  const pointerEvents=['pointerdown','pointermove','pointerup','pointercancel'];
  function dispose(){
    if(disposed)return;
    disposed=true;cancelAnimationFrame(raf);
    observer?.disconnect();window.removeEventListener('resize',resize);
    for(const name of pointerEvents)canvas.removeEventListener(name,pointer);
    canvas.removeEventListener('keydown',key);canvas.removeEventListener('keyup',key);
    frameListeners.clear();pointerListeners.clear();keyListeners.clear();resizeListeners.clear();
    canvas.remove();
  }
  try{
    resize();
    observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;
    observer?.observe(canvas);
    window.addEventListener('resize',resize);
    for(const name of pointerEvents)canvas.addEventListener(name,pointer);
    canvas.addEventListener('keydown',key);canvas.addEventListener('keyup',key);
    raf=requestAnimationFrame(loop);
    return {api:Object.freeze({canvas,g,getViewport,
      onFrame:fn=>register(frameListeners,fn),
      onPointer:fn=>register(pointerListeners,fn),
      onKey:fn=>register(keyListeners,fn),
      onResize(fn){
        const remove=register(resizeListeners,fn);
        invoke(new Set([fn]),[getViewport()]);
        return remove;
      }
    }),dispose};
  }catch(error){dispose();throw error;}
}
`;
