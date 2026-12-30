// Include camera passes and their batched commits only for CameraFrame projects.
export const CAMERA_EFFECTS_SOURCE=String.raw`
  const pendingFrames=new Set();
  function updateCamera(frame,commit=false){
    if (!frame.app.graphicsDevice) return;
    if (frame.enabled===false) {
      // A direct camera still needs a draw to pick up new effects or scaling.
      bindingFor(frame.app)?.redraw();
      return;
    }
    if (graphicsDepth && !commit) {pendingFrames.add(frame);return;}
    frame.update();
    bindingFor(frame.app)?.redraw();
  }
  function commitCamera(frame){
    if (pendingFrames.delete(frame)) {
      try {updateCamera(frame,true);} catch (_e) { /* Isolate a failed optional pass. */ }
    }
  }
  // Keep Low single-sampled. Some WebGL2 devices round 2x MSAA up
  // to 4x. Reuse an enabled spatial effect without adding a new pass.
  function cameraAA(frame,device) {
    const {rendering,taa}=frame;
    let original;
    return function apply(level,dispose=false) {
      const restore=level===null;
      if (restore && !original) return;
      if (!original) {
        const smaa=frame.getEffect?.('smaa');
        original={samples:rendering.samples,smaa,spatial:smaa?.enabled,temporal:taa?.enabled};
      }
      const {samples,smaa,temporal,spatial}=original;
      const useTaa=restore ? temporal : level==='high' && temporal;
      const useSmaa=restore ? spatial : !!spatial && (level==='low' || (level==='high' && !useTaa));
      let target=1;
      if (restore) target=samples;
      else if (level==='high' && !useTaa && !useSmaa) target=Math.min(device.maxSamples || 1,4);
      let changed=false;
      if (taa && taa.enabled!==useTaa) {taa.enabled=useTaa;changed=true;}
      if (smaa && smaa.enabled!==useSmaa) {smaa.enabled=useSmaa;changed=true;}
      if (target!==rendering.samples) {rendering.samples=target;changed=true;}
      if (restore) original=null;
      if (changed && !dispose) updateCamera(frame);
    };
  }
  // CameraFrame rebuilds its own passes on update. Change only built-in
  // optional effects and commit once together with sampling and scene scale.
  function cameraPostProcessing(frame){
    const settings=[];
    function toggle(effect,disabled){
      if (typeof effect?.enabled==='boolean')
        settings.push(managedSetting(effect,'enabled',(base,level)=>disabled(level) ? false : base));
    }
    function cap(effect,key,limit){
      if (Number.isFinite(effect?.[key]))
        settings.push(managedSetting(effect,key,(base,level)=>
          level==='low' && effect.enabled ? Math.min(base,limit) : base));
    }
    toggle(frame.dof,Boolean);
    toggle(frame.ssao,Boolean);
    // Restore enabled first when moving from Battery Saver to Performance.
    // Let CameraFrame manage depth dependencies and release unused passes.
    const fog=frame.volumetricFog;
    toggle(fog,level=>level==='off');
    cap(fog,'scale',.25);
    cap(fog,'steps',12);
    cap(fog,'localSteps',6);
    const bloom=frame.bloom;
    toggle(bloom,level=>level==='off');
    cap(bloom,'blurLevel',2);
    if (typeof bloom?.highQuality==='boolean')
      settings.push(managedSetting(bloom,'highQuality',(base,level)=>level==='low' ? false : base));
    if (!settings.length) return;
    return function apply(level,dispose=false){
      let changed=false;
      for (const set of settings) if (set(level)) changed=true;
      if (changed && !dispose) updateCamera(frame);
    };
  }
  // An inactive effect stack alone does not mean a frame is redundant.
  // Only an explicitly approved LDR camera may draw to the back buffer.
  function directCamera(binding,frame){
    const {app,library:pc}=binding, camera=frame.cameraComponent;
    if (!camera || !frame.enabled || !Array.isArray(frame.effects)) return;
    const rendering=frame.rendering;
    let bypassed=false;
    function eligible(){
      const device=app.graphicsDevice, clear=camera.clearColor;
      if (!automaticGraphics || app.xr?.active || !device || device.contextLost ||
          device.samples!==1 || rendering.samples!==1 || rendering.renderTargetScale!==1 ||
          rendering.renderFormats?.length!==0 || rendering.sceneColorMap || rendering.sceneDepthMap ||
          rendering.stencil || rendering.sharpness || frame.debug || camera.renderTarget ||
          camera.renderSceneColorMap || camera.renderSceneDepthMap || camera.postEffectsEnabled ||
          camera.toneMapping!==pc.TONEMAP_LINEAR || rendering.toneMapping!==pc.TONEMAP_LINEAR ||
          camera.gammaCorrection!==pc.GAMMA_SRGB || !camera.clearColorBuffer ||
          !clear || clear.r!==0 || clear.g!==0 || clear.b!==0 || clear.a!==1 ||
          camera.framePasses?.length!==(bypassed ? 0 : 1) ||
          (!bypassed && camera.framePasses[0]!==frame.renderPassCamera)) return false;
      const effects=frame.effects;
      for (let i=0;i<effects.length;i++) if (effects[i].active!==false) return false;
      return true;
    }
    function restore(){
      bypassed=false;
      frame.enabled=true;
      frame.update();
    }
    // Recheck dynamic native effects on real draws only, including explicit
    // on-demand draws. Never replace the creator's CameraFrame.update method.
    function sync(){
      if (frame.enabled) bypassed=false;
      else if (!bypassed) return;
      if (eligible()) {
        if (!bypassed) {
          frame.enabled=false;
          bypassed=true;
        }
      } else if (bypassed) restore();
    }
    // Precompilation builds the frame graph without firing prerender.
    // Use the same eligibility check for every opted-in camera on both paths.
    const cameras=binding.directCameras ??= new Set();
    cameras.add(sync);
    const draw=app.on('prerender',sync);
    return {
      get active(){return bypassed;},
      release(destroying){
        cameras.delete(sync);
        draw.off();
        if (bypassed && !destroying && app.graphicsDevice) restore();
      }
    };
  }
  function installCamera(binding,frame,options){
    const device=frame.app.graphicsDevice;
    const rendering=frame.rendering;
    const scales=options.sceneScale!==false && binding && !binding.camera &&
      Number.isFinite(rendering.renderTargetScale);
    const aa=options.antiAliasing ? null : cameraAA(frame,device);
    const off=aa && listenEffect('antiAliasing',aa);
    const post=options.postProcessing===false ? null : cameraPostProcessing(frame);
    const offPost=post && listenEffect('postProcessing',post);
    const direct=binding && options.bypassEmptyFrame===true ? directCamera(binding,frame) : null;
    if (scales) {
      const value=managedSetting(rendering,'renderTargetScale',
        (start,scale)=>scale===1 ? start : Math.max(.1,start*scale));
      binding.camera={frame,direct,active:false,scale(scale){
        this.active=binding.sceneScale();
        if (value(scale)) updateCamera(frame);
      }};
      sizeEngine(binding);
      binding.reset();
    }
    if (direct) binding.redraw();
    if (!off && !offPost && !scales && !direct) return;
    return function(destroying,removing){
      off?.();
      offPost?.();
      const camera=scales && binding.camera;
      if (camera) binding.camera=null;
      if (aa) aa(null,destroying || removing || !device);
      if (post) post(null,destroying || removing || !device);
      direct?.release(destroying || removing);
      if (destroying || !device) {pendingFrames.delete(frame);return;}
      if (camera) {
        camera.scale(1);
        sizeEngine(binding);
        binding.reset();
      }
      // Explicit unregister can be immediately followed by frame.destroy().
      if (removing) pendingFrames.delete(frame);
      else commitCamera(frame);
    };
  }
  function registerCamera(group,frame,options){
    const binding=bindingFor(frame.app);
    // Compare requested ownership before reading the already managed frame.
    const policy=(options.sceneScale===false ? '' : 'scale') + (options.antiAliasing ? '' : 'aa') +
      (options.postProcessing===false ? '' : 'post') + (options.bypassEmptyFrame===true ? 'direct' : '');
    manageEffect(group,frame,policy,binding,frame.cameraComponent,()=>installCamera(binding,frame,options));
  }
`;
