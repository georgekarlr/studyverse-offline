// Guest-only helpers shared by custom WebGL renderers and the managed game loop.
export const FRAME_TOOLS_SOURCE = String.raw`
  // An advisory starting point without allocating a probe GL context.
  var performanceProfiles = Object.freeze({
    low: Object.freeze({tier:'low',particleScale:0.5,shadowInterval:3,lodScale:1.5}),
    medium: Object.freeze({tier:'medium',particleScale:0.75,shadowInterval:2,lodScale:1.15}),
    high: Object.freeze({tier:'high',particleScale:1,shadowInterval:1,lodScale:1})
  });
  var deviceTier;
  function getPerformanceProfile() {
    if (!deviceTier) {
      var nav=typeof navigator==='object' ? navigator : {};
      var ram=nav.deviceMemory, threads=nav.hardwareConcurrency;
      var budget=typeof window==='object' && window.__STUDYVERSE_POLICY__?.workingSetBudgetBytes;
      var small=(ram>0 && ram<=2) || (threads>0 && threads<=2) || (budget>0 && budget<=67108864);
      deviceTier=small ? 'low' : ram>=8 && threads>=6 ? 'high' : 'medium';
    }
    var requested=graphicsModes[graphicsMode].tier;
    var lower=gameRelief || memoryPressure || gamePower==='low-power';
    return performanceProfiles[requested || (lower ? 'low' : deviceTier)];
  }

  // Submit all shader links first. Only query completion while drivers are
  // compiling, then the caller can validate link status and fetch uniforms.
  async function prepareWebGLPrograms(gl, programs, signal) {
    if (!Array.isArray(programs) || !programs.length || programs.length>64 || !gl)
      throw Error('Provide one to 64 linked programs.');
    var ext=gl.getExtension('KHR_parallel_shader_compile');
    if (!ext) return false;
    var pending=programs.slice(), started=performance.now();
    while (pending.length) {
      if (signal?.aborted || gl.isContextLost() || memoryStopped) return false;
      for (var i=pending.length-1;i>=0;i--) {
        if (gl.getProgramParameter(pending[i],ext.COMPLETION_STATUS_KHR)) pending.splice(i,1);
      }
      if (!pending.length) return true;
      if (performance.now()-started>=3000) return false;
      await new Promise(function(resolve){setTimeout(resolve,8);});
    }
    return true;
  }

  // Keep fractional display cadence, dropping expired deadlines after stalls.
  function nextFrameDeadline(now,due,interval) {
    if (!due || now-due>=interval || due-now>interval) return now+interval;
    return due+interval;
  }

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
