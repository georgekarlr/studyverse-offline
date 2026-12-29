// Visual poses only. Game physics, hit windows and study state stay on the
// simulation clock. No timers are created outside the game's own frame loop.
export const ANIMATION_SCHEDULER_SOURCE = String.raw`
  // Only deformed meshes mark their ancestors as rendered in PlayCanvas.
  // Test once at registration. Rigid props and transform-only clips need
  // full pose updates even when their entities are in the camera frustum.
  function deformedInstance(mesh){return !!(mesh.skinInstance || mesh.morphInstance);}
  function deformedNode(node){
    return node.render?.meshInstances?.some(deformedInstance) ||
      node.model?.meshInstances?.some(deformedInstance);
  }
  function createAnimationScheduler(options={}) {
    const budget=options.budgetMs ?? 2;
    if (!Number.isFinite(budget) || budget<=0 || budget>16) throw Error('Choose an animation budget up to 16 ms.');
    const native=new Map();
    let poses=null,closed=false;
    // Native characters have no sampler, clock or visibility pass here.
    // PlayCanvas handles culling, clip events and spreading out evaluations.
    function track(anim,initial={}) {
      const app=anim?.system?.app;
      const binding=bindingFor(app), pc=binding?.library;
      if (closed || !pc?.AnimComponent || !(anim instanceof pc.AnimComponent) || native.has(anim))
        throw Error('Provide an active PlayCanvas animation component once.');
      const offscreen=anim.offscreenUpdate;
      const critical=initial.critical===true;
      const mode=critical ? pc.OFFSCREENUPDATE_FULL :
        offscreen===pc.OFFSCREENUPDATE_FULL && (anim.rootBone || anim.entity)?.findOne(deformedNode)
          ? pc.OFFSCREENUPDATE_STATE : offscreen;
      const releaseMotion=initial.pauseWithGame===false ? null : trackMotion(binding,anim,'AnimComponent');
      let interval=anim.evaluationInterval, applied=interval;
      function setFar(far) {
        if (!native.has(anim)) return;
        if (applied!==anim.evaluationInterval) interval=anim.evaluationInterval;
        let next=critical ? 1 : interval;
        if (far && !critical) {
          profileListeners.add(refresh);
          const tier=getPerformanceProfile().tier;
          next=Math.max(interval,tier==='low' ? 4 : tier==='medium' ? 3 : 2);
        } else profileListeners.delete(refresh);
        if (anim.evaluationInterval!==next) anim.evaluationInterval=next;
        applied=next;
      }
      function refresh(){setFar(true);}
      function release(){
        if (!native.delete(anim)) return;
        releaseMotion?.();
        profileListeners.delete(refresh);
        app.off('destroy',release);
        anim.off('beforeremove',release);
        if (applied!==interval && anim.evaluationInterval===applied) anim.evaluationInterval=interval;
        if (mode!==offscreen && anim.offscreenUpdate===mode) anim.offscreenUpdate=offscreen;
      }
      native.set(anim,release);
      app.once('destroy',release);
      anim.once('beforeremove',release);
      if (mode!==offscreen) anim.offscreenUpdate=mode;
      setFar(initial.far);
      return Object.freeze({setFar,dispose:release});
    }
    function add(sample,initial) {
      if (closed) throw Error('Animation scheduler is closed.');
      if (!poses) poses=customPoses(budget);
      return poses.add(sample,initial);
    }
    function update(dt){return poses ? poses.update(dt) : 0;}
    function dispose(){
      if (closed) return;
      closed=true;
      if (typeof untrack==='function') untrack();
      for (const release of native.values()) release();
      poses?.dispose();
      poses=null;
    }
    const untrack=registerGlobalCleanup?.(dispose);
    return Object.freeze({track,add,update,dispose});
  }

  // Only the first explicit custom pose allocates the sampling queues.
  function customPoses(budget) {
    const slots=[],free=[];
    let cursor=0, closed=false, running=false,epoch=0;
    function add(sample,initial={}) {
      if (closed || typeof sample!=='function' || (!free.length && slots.length>=1024))
        throw Error('Provide up to 1024 animation callbacks.');
      const index=free.length ? free.pop() : slots.length;
      const entry={sample,critical:initial.critical===true,visible:initial.visible!==false,
        far:initial.far===true,elapsed:0,created:epoch};
      slots[index]=entry;
      return Object.freeze({
        setVisible(value){entry.visible=!!value;if (!entry.visible) entry.elapsed=0;},
        setFar(value){entry.far=!!value;},
        dispose(){
          if (slots[index]!==entry) return;
          entry.sample=null;slots[index]=null;free.push(index);
        }
      });
    }
    function update(dt) {
      if (closed || !slots.length) return 0;
      if (running || !Number.isFinite(dt) || dt<0) throw Error('Provide one animation step in seconds.');
      running=true;epoch++;
      const start=performance.now(), n=slots.length, profile=getPerformanceProfile();
      const interval=1/(profile.tier==='low'?12:profile.tier==='medium'?20:30);
      let updates=0;
      try {
        for (let i=0;i<n && !closed;i++) {
          const item=slots[i];
          if (!item || item.created===epoch) continue;
          if (item.critical) {
            item.sample(dt);updates++;animationSamples++;
          } else if (item.visible) item.elapsed=Math.min(0.15,item.elapsed+dt);
        }
        let resume=-1, exhausted=false;
        for (let j=0;j<n && !closed;j++) {
          const index=(cursor+j)%n, item=slots[index];
          if (!item || item.critical || item.created===epoch || !item.visible || !item.elapsed) continue;
          if (item.far && item.elapsed+1e-6<interval) continue;
          if (!exhausted && performance.now()-start>=budget) exhausted=true;
          if (exhausted) {
            if (resume<0) resume=index;
            animationDeferrals++;continue;
          }
          const elapsed=item.elapsed;
          item.elapsed=0;item.sample(elapsed);updates++;animationSamples++;
        }
        cursor=resume>=0?resume:(cursor+1)%n;
        return updates;
      } finally {running=false;}
    }
    function dispose(){
      closed=true;
      for (const item of slots) if (item) item.sample=null;
      slots.length=free.length=0;
    }
    return {add,update,dispose};
  }
`;
