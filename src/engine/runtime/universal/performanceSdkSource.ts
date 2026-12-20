// Emitted inside the isolated game SDK. No renderer or engine dependency.
export const PERFORMANCE_SDK_SOURCE = String.raw`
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
  var slowTime=0, fastTime=0, lastScaleAt=0;
  function publishGraphics() {
    try {window.StudyVerseAssets?.setTextureQuality?.(automaticGraphics ? (graphicsMode==='battery' ? 'performance' : graphicsMode) : 'original');} catch (_e) {}
    updateEngines();
    graphicsListeners.forEach(function(fn){ try { fn(); } catch(_e) {} });
  }
  function receiveGraphics(event) {
    if (window.parent === window || event.source !== window.parent ||
        !event.data || event.data.type !== 'STUDYVERSE_GRAPHICS_PRESET' ||
        !event.ports || !event.ports[0]) return;
    var port=event.ports[0], mode=event.data.mode;
    var support = graphicsCapabilities();
    if (typeof mode !== 'string' || !Object.prototype.hasOwnProperty.call(graphicsModes,mode) ||
        (!support.fps && !support.resolution)) {port.postMessage('unsupported');port.close();return;}
    if (mode==='performance' && event.data.batterySaver===true) mode='battery';
    // The host supplies only a starting scale. Reopening the menu must not
    // override adaptive decisions made since the previous support check.
    var initial=event.data.autoScale;
    var scale=mode==='auto' && (initial===0.8 || initial===0.9) ? initial : graphicsModes[mode].scale;
    if (graphicsMode!==mode || (!graphicsInitialized && scale!==graphicsScale)) {
      graphicsMode=mode;
      graphicsScale=scale;
      slowTime=fastTime=lastScaleAt=0;
      graphicsClocks.forEach(function(clock){clock.reset();});
      publishGraphics();
    }
    graphicsInitialized=true;
    port.postMessage({status:'applied',fps:support.fps,resolution:support.resolution,batterySaver:true});
    port.close();
  }
  if (typeof window!=='undefined' && typeof window.addEventListener==='function') {
    window.addEventListener('message',receiveGraphics);
    if (registerGlobalCleanup) registerGlobalCleanup(function(){
      window.removeEventListener('message',receiveGraphics);
      graphicsClocks.clear(); graphicsListeners.clear();
    });
  }
  // Sample the first running loop only. Ignore pauses and isolated hitches.
  function sampleResolution(clock,ms,now) {
    if (graphicsMode!=='auto' || !ms || ms>250) return;
    if (clock && (graphicsClocks.values().next().value!==clock ||
        (!graphicsListeners.size && (!automaticGraphics || explicitSizing || !engineBindings.size)))) return;
    // Tolerate minor timing jitter during recovery. Avoid allocating a
    // larger drawing buffer while other resources are being trimmed.
    if (ms > 22) {slowTime+=ms;fastTime=0;}
    else {
      slowTime=Math.max(0,slowTime-ms*2);
      fastTime=memoryPressure ? 0 : ms<18 ? fastTime+ms : Math.max(0,fastTime-ms*2);
    }
    if (now-lastScaleAt < 1800) return;
    var next=graphicsScale;
    if (slowTime>=550) next=Math.max(0.6,graphicsScale-0.1);
    else if (fastTime>=4500) next=Math.min(1,graphicsScale+0.1);
    next=Math.round(next*10)/10;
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
      var count=0;
      for(var i=0;i<matrices.length;i++){
        world.multiplyMatrices(mesh.matrixWorld,matrices[i]);
        bounds.copy(geometry.boundingSphere).applyMatrix4(world);
        if(!frustum.intersectsSphere(bounds) || (occluded && occluded(i,bounds)===true)) continue;
        mesh.setMatrixAt(count++,matrices[i]);
      }
      mesh.count=count;
      if(count){
        var attr=mesh.instanceMatrix;
        if(attr.clearUpdateRanges && attr.addUpdateRange){attr.clearUpdateRanges();attr.addUpdateRange(0,count*16);}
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
    function hidden(id,drawProxy){
      if(disposed || !gl || !gl.createQuery || gl.isContextLost())return false;
      var target=gl.ANY_SAMPLES_PASSED_CONSERVATIVE;
      if(!target || gl.getQuery(target,gl.CURRENT_QUERY))return false;
      var r=records.get(id);
      if(!r){
        if(records.size>=128)return false;
        r={misses:0,query:null};records.set(id,r);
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
