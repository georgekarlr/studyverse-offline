// Visual poses only. Game physics, hit windows and study state stay on the
// simulation clock. No timers are created outside the game's own frame loop.
export const ANIMATION_SCHEDULER_SOURCE = String.raw`
  var animationSamples=0, animationDeferrals=0;
  function createAnimationScheduler(options={}) {
    const budget=options.budgetMs ?? 2;
    if (!Number.isFinite(budget) || budget<=0 || budget>16) throw Error('Choose an animation budget up to 16 ms.');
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
      if (closed) return;
      closed=true;
      for (const item of slots) if (item) item.sample=null;
      slots.length=free.length=0;
    }
    if (registerGlobalCleanup) registerGlobalCleanup(dispose);
    return Object.freeze({add,update,dispose});
  }
`;
