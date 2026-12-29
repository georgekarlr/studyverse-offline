// Guest-only helpers for StudyVerse quality presets and frame statistics.
export const FRAME_TOOLS_SOURCE = String.raw`
  // An advisory starting point without allocating a probe GL context.
  var performanceProfiles = Object.freeze({
    low: Object.freeze({tier:'low',particleScale:0.5,shadowInterval:3,farAnimationInterval:4,lodScale:1.5}),
    medium: Object.freeze({tier:'medium',particleScale:0.75,shadowInterval:2,farAnimationInterval:3,lodScale:1.15}),
    high: Object.freeze({tier:'high',particleScale:1,shadowInterval:1,farAnimationInterval:2,lodScale:1})
  });
  const profileListeners=new Set();
  function refreshProfile(){
    if (!profileListeners.size) return;
    const profile=getPerformanceProfile();
    profileListeners.forEach(function(fn){try {fn(profile);} catch (_e) {}});
  }
  var deviceTier;
  function defaultPerformanceTier() {
    if (!deviceTier) {
      var nav=typeof navigator==='object' ? navigator : {};
      var ram=nav.deviceMemory, threads=nav.hardwareConcurrency;
      var budget=typeof window==='object' && window.__STUDYVERSE_POLICY__?.workingSetBudgetBytes;
      var small=(ram>0 && ram<=2) || (threads>0 && threads<=2) || (budget>0 && budget<=67108864);
      deviceTier=small ? 'low' : ram>=8 && threads>=6 ? 'high' : 'medium';
    }
    return deviceTier;
  }
  function getPerformanceProfile() {
    var requested=graphicsModes[graphicsMode].tier;
    var lower=gameRelief || memoryPressure || gamePower==='low-power';
    return performanceProfiles[requested || (lower ? 'low' : defaultPerformanceTier())];
  }

  // Count presentations separately from PlayCanvas update ticks. Ordinary
  // FPS reads use the running sum. Only detailed diagnostics sort intervals.
  function frameIntervals() {
    const values=new Float64Array(120);
    let head=0,count=0,sum=0,average=16.67,last=0;
    let snapshot=null,sorted=null,dirty=false;
    return {
      get fps(){return count ? Math.round(10000*count/sum)/10 : 0;},
      get latest(){return snapshot;},
      get average(){return average;},
      get last(){return last;},
      reset(){head=count=sum=last=0;average=16.67;snapshot=null;dirty=false;},
      add(ms){
        dirty=true;
        last=ms;
        average=average*.85+Math.min(250,ms)*.15;
        if (count===values.length) sum-=values[head]; else count++;
        sum+=ms;
        values[head]=ms;
        head=(head+1)%values.length;
      },
      read(){
        if (!dirty && snapshot) return snapshot;
        dirty=false;
        if (!count) return snapshot={fps:0,frameIntervalP50Ms:null,frameIntervalP95Ms:null,worstFrameIntervalMs:null};
        sorted ??= new Float64Array(values.length);
        sorted.set(values);
        (count===sorted.length ? sorted : sorted.subarray(0,count)).sort();
        return snapshot={
          fps:this.fps,
          frameIntervalP50Ms:Math.round(sorted[Math.floor((count-1)*0.5)]*100)/100,
          frameIntervalP95Ms:Math.round(sorted[Math.floor((count-1)*0.95)]*100)/100,
          worstFrameIntervalMs:Math.round(sorted[count-1]*100)/100
        };
      }
    };
  }
`;

export const FRAME_SECTIONS_SOURCE = String.raw`
  // A mark attributes elapsed CPU time since the preceding boundary. No
  // user-controlled names, allocation per mark or synchronous GPU queries.
  function frameSections(now) {
    var sums=new Float64Array(4), counts=new Uint32Array(4), current=new Float64Array(4);
    var stamp=0, mask=0, open=false;
    function mark(section) {
      if (!open) return;
      var index=section==='physics'?0:section==='effects'?1:section==='render'?2:section==='animation'?3:-1;
      if (index<0) return;
      var end=now();
      current[index]+=Math.max(0,end-stamp);
      stamp=end;
      mask|=1<<index;
    }
    function read(index) {return counts[index]?Math.round(sums[index]*100/counts[index])/100:null;}
    return {
      mark:mark,
      begin:function(start){stamp=start;mask=0;current.fill(0);open=true;},
      end:function(){
        open=false;
        for(var i=0;i<4;i++) if(mask & (1<<i)){sums[i]+=current[i];counts[i]++;}
      },
      stats:function(){return {physicsMs:read(0),effectsMs:read(1),renderMs:read(2),animationMs:read(3)};},
      reset:function(){sums.fill(0);counts.fill(0);open=false;}
    };
  }
`;
