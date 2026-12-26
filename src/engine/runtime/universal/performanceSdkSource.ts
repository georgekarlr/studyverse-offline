import { ADVANCED_GRAPHICS_SOURCE } from './advancedGraphicsSource';

// Emitted inside the isolated game SDK. No renderer or engine dependency.
export const PERFORMANCE_SDK_SOURCE = String.raw`
  ${ADVANCED_GRAPHICS_SOURCE}
  var graphicsModes = {
    auto: {fps:0,scale:1,tier:null},
    battery: {fps:30,scale:0.6,tier:'low'},
    performance: {fps:30,scale:0.75,tier:'low'},
    balanced: {fps:60,scale:0.9,tier:'medium'},
    high: {fps:60,scale:1,tier:'high'},
    ultra: {fps:120,scale:1,tier:'high'}
  };
  var graphicsMode = 'auto', graphicsScale = 1, graphicsInitialized = false;
  var adaptiveLoops=0;
  var graphicsListeners = new Set(), graphicsClocks = new Set();
  var slowTime=0, fastTime=0, lastScaleAt=0, windowMs=0, windowFrames=0;
  function publishGraphics() {
    try {window.StudyVerseAssets?.setTextureQuality?.(textureQuality());} catch (_e) {}
    updateEngines();
    graphicsListeners.forEach(function(fn){ try { fn(); } catch(_e) {} });
  }
  function receiveGraphics(event) {
    if (window.parent === window || event.source !== window.parent ||
        !event.data || event.data.type !== 'STUDYVERSE_GRAPHICS_PRESET' ||
        !event.ports || !event.ports[0]) return;
    var port=event.ports[0], mode=event.data.mode;
    if (typeof mode!=='string' || !Object.prototype.hasOwnProperty.call(graphicsModes,mode)) {
      port.postMessage('unsupported');port.close();return;
    }
    if (mode==='performance' && event.data.batterySaver===true) mode='battery';
    var previous=graphicsOverrides, next=parseOverrides(event.data.advanced);
    var modeChanged=graphicsMode!==mode;
    var resize=!graphicsInitialized || modeChanged || previous.scale!==next.scale || previous.dynamic!==next.dynamic;
    var retime=modeChanged || previous.fps!==next.fps;
    gameModeEnabled=event.data.gameMode===true;
    graphicsMode=mode;
    graphicsOverrides=next;
    if (gameRelief && (!gameModeEnabled || mode!=='auto' || !dynamicResolution())) setGameRelief(false);
    if (resize) {
      var initial=event.data.autoScale;
      graphicsScale=mode==='auto' && !next.scale && dynamicResolution() && (initial===0.8 || initial===0.9)
        ? initial : scaleCeiling();
    }
    if (resize || retime) {
      slowTime=fastTime=lastScaleAt=windowMs=windowFrames=0;
      graphicsClocks.forEach(function(clock){clock.reset();});
    }
    // A late renderer will read the latest settings when it attaches.
    if (resize || retime || previous.texture!==next.texture) publishGraphics();
    publishEffects(previous);
    graphicsInitialized=true;
    var support=graphicsCapabilities(), controls=advancedCapabilities(support);
    if (!Object.values(controls).some(Boolean)) port.postMessage('unsupported');
    else port.postMessage({status:'applied',fps:support.fps,resolution:support.resolution,batterySaver:true,advanced:controls});
    port.close();
  }
  if (typeof window!=='undefined' && typeof window.addEventListener==='function') {
    window.addEventListener('message',receiveGraphics);
    if (registerGlobalCleanup) registerGlobalCleanup(function(){
      window.removeEventListener('message',receiveGraphics);
      graphicsClocks.clear(); graphicsListeners.clear();
      effectHandlers.shadows.clear();effectHandlers.antiAliasing.clear();
    });
  }
  // Sample the first running loop only. Ignore pauses and isolated hitches.
  function sampleResolution(clock,ms,now) {
    if (!dynamicResolution() || !ms) return;
    if (clock && (graphicsClocks.values().next().value!==clock ||
        (!graphicsListeners.size && (!automaticGraphics || explicitSizing || !engineBindings.size)))) return;
    if (ms>250) {windowMs=windowFrames=slowTime=fastTime=0;return;}
    // Average uneven display intervals. A 45 FPS cap on a 60 Hz display
    // alternates short and long frames even at steady performance.
    windowMs+=ms;windowFrames++;
    if (windowMs<250) return;
    var mean=windowMs/windowFrames, elapsed=windowMs;
    windowMs=windowFrames=0;
    var budget=1000/Math.min(60,graphicsRate() || 60);
    if (mean>budget*1.32) {slowTime+=elapsed;fastTime=0;}
    else {
      slowTime=Math.max(0,slowTime-elapsed*2);
      fastTime=memoryPressure ? 0 : mean<budget*1.08 ? fastTime+elapsed : Math.max(0,fastTime-elapsed*2);
    }
    // Only reduce creator-registered effects after a sustained slowdown at
    // low resolution. Explicit overrides always win. Recover one step at a
    // time and require a longer stable interval to avoid quality oscillation.
    if (gameModeEnabled && automaticGraphics && graphicsMode==='auto') {
      if (!gameRelief && (memoryPressure || (slowTime>=1100 && graphicsScale<=0.7))) {
        setGameRelief(true);
        fastTime=0;
      } else if (gameRelief && !memoryPressure && fastTime>=6500 && graphicsScale>=scaleCeiling()) {
        setGameRelief(false);
        fastTime=0;
        lastScaleAt=now;
      }
    }
    if (now-lastScaleAt<1800) return;
    var next=graphicsScale, ceiling=scaleCeiling();
    if (slowTime>=550) next=Math.max(graphicsOverrides.dynamic ? 0.5 : 0.6,graphicsScale-0.1);
    else if (fastTime>=4500) next=Math.min(ceiling,graphicsScale+0.1);
    next=Math.min(ceiling,Math.round(next*100)/100);
    if(next!==graphicsScale){
      graphicsScale=next;
      slowTime=fastTime=0;
      lastScaleAt=now;
      publishGraphics();
    }
  }

  // Batch repeated meshes with a shared geometry and material. Supply a
  // conservative occlusion predicate only if the game has visibility data.
  function createInstanceBatch(THREE,geometry,material,capacity) {
    if (!Number.isInteger(capacity) || capacity<1 || capacity>100000 ||
        !THREE || typeof THREE.InstancedMesh!=='function') throw Error('Invalid instance batch.');
    var mesh=new THREE.InstancedMesh(geometry,material,capacity);
    var frustum=new THREE.Frustum(), vp=new THREE.Matrix4(), world=new THREE.Matrix4(), bounds=new THREE.Sphere();
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    mesh.count=0; mesh.frustumCulled=false;
    var disposed=false;
    function update(camera,matrices,occluded) {
      if(disposed || !camera || !matrices || !Number.isInteger(matrices.length) ||
         matrices.length<0 || matrices.length>capacity) throw Error('Invalid instance update.');
      camera.updateWorldMatrix(true,false);
      mesh.updateWorldMatrix(true,false);
      vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(vp,camera.coordinateSystem,camera.reversedDepth);
      var count=0,first=capacity,last=-1,attr=mesh.instanceMatrix;
      for(var i=0;i<matrices.length;i++){
        world.multiplyMatrices(mesh.matrixWorld,matrices[i]);
        bounds.copy(geometry.boundingSphere).applyMatrix4(world);
        if(!frustum.intersectsSphere(bounds) || (occluded && occluded(i,bounds)===true)) continue;
        // Compare the packed, visible slot. Culling can move an instance even
        // when its world transform did not change.
        var values=matrices[i].elements;
        for(var k=0;k<16;k++) {
          if(attr.array[count*16+k]===Math.fround(values[k])) continue;
          mesh.setMatrixAt(count,matrices[i]);
          first=Math.min(first,count);last=count;
          break;
        }
        count++;
      }
      mesh.count=count;
      if(last>=first){
        if(attr.clearUpdateRanges && attr.addUpdateRange && attr.updateRanges){
          // Preserve writes still awaiting their first render.
          var low=first*16,high=(last+1)*16;
          for(var range of attr.updateRanges){low=Math.min(low,range.start);high=Math.max(high,range.start+range.count);}
          attr.clearUpdateRanges();attr.addUpdateRange(low,high-low);
        }
        attr.needsUpdate=true;
      }
      return count;
    }
    function dispose(){
      if(disposed)return;
      disposed=true;mesh.removeFromParent();mesh.dispose();
    }
    if(registerGlobalCleanup)registerGlobalCleanup(dispose);
    return Object.freeze({mesh:mesh,update:update,dispose:dispose});
  }

  // Non-blocking WebGL2 occlusion queries. The caller draws a conservative
  // proxy against the current depth buffer with depth and color writes off.
  function createVisibilityQueries(gl) {
    var records=new Map(), disposed=false;
    function reset(){
      records.forEach(function(r){if(r.query)gl.deleteQuery(r.query);});
      records.clear();
    }
    function hidden(id,drawProxy,revision){
      if(disposed || !gl || !gl.createQuery || gl.isContextLost())return false;
      var target=gl.ANY_SAMPLES_PASSED_CONSERVATIVE;
      if(!target || gl.getQuery(target,gl.CURRENT_QUERY))return false;
      var r=records.get(id);
      if (r && r.revision!==revision) {
        if (r.query) gl.deleteQuery(r.query);
        records.delete(id);
        r=null;
      }
      if(!r){
        if(records.size>=128)return false;
        r={misses:0,query:null,revision:revision};records.set(id,r);
      }
      if(r.query){
        if(!gl.getQueryParameter(r.query,gl.QUERY_RESULT_AVAILABLE))return false;
        r.misses=gl.getQueryParameter(r.query,gl.QUERY_RESULT)?0:r.misses+1;
        gl.deleteQuery(r.query);r.query=null;
      }
      var q=gl.createQuery();
      if(!q)return false;
      gl.beginQuery(target,q);
      try{drawProxy();r.query=q;}
      finally{gl.endQuery(target);if(!r.query)gl.deleteQuery(q);}
      return r.misses>=2;
    }
    function dispose(){disposed=true;reset();}
    if(registerGlobalCleanup)registerGlobalCleanup(dispose);
    return Object.freeze({hidden:hidden,reset:reset,dispose:dispose});
  }

  // Enable native sleeping where available and expose explicit wake on input.
  function createPhysicsSleep(engine, matter) {
    var previous=engine && engine.enableSleeping;
    if(engine && matter && matter.Sleeping) engine.enableSleeping=true;
    function sleeping(body) {
      return typeof body.isSleeping==='function' ? body.isSleeping() : body.isSleeping===true;
    }
    function wake(body) {
      if(typeof body.wakeUp==='function')body.wakeUp();
      else if(matter && matter.Sleeping)matter.Sleeping.set(body,false);
    }
    function dispose(){if(engine && matter && matter.Sleeping)engine.enableSleeping=previous;}
    if(registerGlobalCleanup)registerGlobalCleanup(dispose);
    return Object.freeze({sleeping:sleeping,wake:wake,dispose:dispose});
  }

  function supportsWasmSimd() {
    try {
      // An empty function returning a v128 constant.
      return typeof WebAssembly==='object' && WebAssembly.validate(new Uint8Array([
        0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,
        10,22,1,20,0,253,12,...new Uint8Array(16),11
      ]));
    } catch(_e){return false;}
  }
`;
