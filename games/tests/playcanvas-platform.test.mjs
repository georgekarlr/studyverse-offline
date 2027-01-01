import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {EventHandler,Vec3} from 'playcanvas';

const project=new URL('../standard-study-games/car-parking-3d-playcanvas/',import.meta.url);

// Supply the host-only imports to the actual game adapter. PlayCanvas's real
// EventHandler provides the listener ordering and removal behavior.
function adapter(path,name,bindings){
  const source=readFileSync(new URL(path,project),'utf8')
    .replace(/^import .*;$/gm,'').replace(/^export /gm,'');
  return new Function(...Object.keys(bindings),source+'\nreturn '+name)(...Object.values(bindings));
}

test('portable projects contain the maintained platform adapters',()=>{
  execFileSync(process.execPath,['tools/sync-game-display.mjs','--check'],{cwd:new URL('../',import.meta.url)});
});

test('preparation hides staged draws and waits for the actual opening render or cancellation',async()=>{
  for(const stop of ['postrender','abort','devicelost','destroy']){
    const controller=new AbortController();
    const app=Object.assign(new EventHandler(),{
      scene:{},frameRequestId:1,graphicsDevice:new EventHandler(),renderNextFrame:true,
    });
    const events=[];
    const prepare=adapter('surface.js','prepareGameplay',{
      async prewarmShaders(engine,scene,options,signal){
        assert.equal(engine,app);
        assert.equal(scene,app.scene);
        assert.equal(signal,controller.signal);
        assert.equal(app.renderNextFrame,false);
        events.push('warm');
        return true;
      }
    });
    const ready=prepare(app,controller.signal,()=>{
      events.push('opening');app.renderNextFrame=true;
    }).then(()=>events.push('ready'));
    await Promise.resolve();
    assert.deepEqual(events,['warm','opening']);
    assert.equal(app.renderNextFrame,true);
    if(stop==='abort')controller.abort();
    else if(stop==='devicelost')app.graphicsDevice.fire(stop);
    else app.fire(stop);
    await ready;
    assert.deepEqual(events,['warm','opening','ready']);
    assert.equal(app.hasEvent('postrender'),false);
    assert.equal(app.hasEvent('destroy'),false);
    assert.equal(app.graphicsDevice.hasEvent('devicelost'),false);
  }
});

test('cancelled shader preparation cannot present a disposed scene',async()=>{
  const controller=new AbortController();
  const app={graphicsDevice:{},scene:{},renderNextFrame:true};
  const prepare=adapter('surface.js','prepareGameplay',{
    async prewarmShaders(){controller.abort();return false;}
  });
  await prepare(app,controller.signal,()=>assert.fail('unexpected opening'));
  assert.equal(app.renderNextFrame,false);
});

test('capped ticks update gameplay and suspended time never advances the simulation',()=>{
  const app=new EventHandler(),frames=[];
  let due=true,running=false,disposed=false;
  function createLoop(present,options){
    function update(dt){
      if(!running)return;
      options.input(dt);
      if(due)present();
    }
    function stop(){app.off('update',update);running=false;}
    function start(target){
      assert.equal(target,app);
      app.on('update',update);
      running=true;
    }
    return {start,stop,isRunning:()=>running,dispose(){disposed=true;stop();}};
  }
  const clock=adapter('platform-display.js','createDisplayClock',{createLoop})(app);
  const callback=(now,present)=>frames.push({now,present});
  function step(dt){app.fire('update',dt);app.fire('framerender');}
  clock.start(callback);
  clock.start(callback);
  for(let i=0;i<120;i++){due=i%4===0;step(1/120);}
  assert.equal(frames.length,120);
  assert.equal(frames.filter(f=>f.present).length,30);
  running=false;
  step(15);
  running=true;
  due=true;step(0);
  due=false;step(.01);
  assert.deepEqual(frames.slice(120).map(f=>f.present),[true,false]);
  assert.equal(frames[120].now,frames[119].now);
  assert.ok(Math.abs(frames[121].now-frames[120].now-10)<1e-6);
  clock.stop();
  step(.01);
  assert.equal(frames.length,122);
  clock.start(callback);
  step(.01);
  assert.equal(frames.length,123);
  clock.dispose();
  assert.ok(disposed);
  assert.equal(app.hasEvent('update'),false);
  assert.equal(app.hasEvent('framerender'),false);
});

test('medium phones share the compact display budget without losing model detail',()=>{
  let tier='low',coarse=false;
  const launch=adapter('surface.js','launchProfile',{
    getPerformanceProfile:()=>({tier}),window:{matchMedia:()=>({matches:coarse})}
  });
  assert.deepEqual(launch(),{lowPower:true,compact:true});
  tier='medium';
  assert.deepEqual(launch(),{lowPower:false,compact:false});
  coarse=true;
  assert.deepEqual(launch(),{lowPower:false,compact:true});
  tier='high';
  assert.deepEqual(launch(),{lowPower:false,compact:false});
});

test('mobile limits stay fixed across rotation while desktop can adjust its budget',()=>{
  let observers=0,binds=0,subscriptions=0,passes=0,resize,limits,aa,updates=0;
  const canvas={clientWidth:800,clientHeight:600,style:{}};
  const app={graphicsDevice:{canvas,maxSamples:4}};
  const open=adapter('surface.js','createSurface',{
    CameraFrame:class{constructor(){passes++;}destroy(){passes--;}},
    attachContextLossHandler(){return {dispose(){}};},
    registerGraphicsEffects(options){
      subscriptions++;
      if(options.antiAliasing)aa=options.antiAliasing;
      else assert.ok(options.cameraFrame);
      return ()=>{subscriptions--;};
    },
    observeViewport(target,callback,opts){
      assert.equal(target,app);assert.equal(++observers,1);binds++;
      limits=opts;
      resize=(width,height)=>{
        canvas.clientWidth=width;canvas.clientHeight=height;
        const ratio=Math.min(limits.maxDpr,Math.sqrt(limits.maxPixels/(width*height)));
        callback({width,height,backingWidth:Math.floor(width*ratio),backingHeight:Math.floor(height*ratio)});
      };
      resize(canvas.clientWidth,canvas.clientHeight);
      return {dispose(){observers--;},setLimits(next){
        limits=next;updates++;resize(canvas.clientWidth,canvas.clientHeight);
      }};
    }
  });
  const surface=open(app,{}, {maxDpr:1.6,pixels:1200000,compact:false,lowPower:false});
  assert.equal(limits.resizeOnDraw,true);
  assert.equal(surface.size.width,1264);
  assert.equal(surface.size.cssWidth,800);
  assert.equal(limits.scale,undefined);
  for(let i=0;i<300;i++)surface.configure(1200000);
  assert.equal(updates,0);
  assert.equal(passes,0);
  aa('high');aa('low');
  assert.equal(passes,1);assert.equal(subscriptions,2);
  aa('off');
  assert.equal(passes,0);assert.equal(subscriptions,1);
  surface.configure(2000000);
  assert.equal(limits.maxPixels,2000000);
  assert.equal(limits.maxDpr,1.6);
  assert.equal(updates,1);
  resize(640,480);
  assert.equal(surface.size.width,1024);
  aa('high');
  surface.dispose();surface.dispose();
  assert.deepEqual([observers,subscriptions,passes,binds],[0,0,0,1]);
  const mobile=open(app,{}, {maxDpr:1.6,pixels:1200000,compact:true,lowPower:true});
  assert.equal(mobile.size.width,640);
  assert.equal(limits.maxDpr,1);
  assert.equal(limits.maxPixels,960*540);
  resize(3840,2160);
  assert.equal(mobile.size.width,960);
  assert.equal(mobile.size.cssWidth,3840);
  mobile.configure(2000000);
  assert.equal(updates,1);
  assert.equal(limits.maxPixels,960*540);
  mobile.dispose();
  assert.deepEqual([observers,subscriptions,passes,binds],[0,0,0,2]);
});

test('a second interruption cancels the stale frame and hidden pages wait for a redraw',async()=>{
  const document={hidden:false},changes=[],canvas={style:{visibility:'visible'}};
  const app=Object.assign(new EventHandler(),{graphicsDevice:{canvas}});
  let handler;
  const watch=adapter('surface.js','watchPresentation',{
    document,async prewarmShaders(){},
    attachContextLossHandler(_,h){handler=h;return {dispose(){handler=null;}};}
  });
  const surface=watch(app,(ok,message,recovering)=>changes.push([ok,recovering]));
  await surface.prepare(new AbortController().signal,()=>{});
  handler.onLost();
  assert.equal(canvas.style.visibility,'hidden');
  handler.onResumeLoop();
  handler.onLost();
  app.fire('postrender');
  assert.deepEqual(changes,[[false,true]]);
  document.hidden=true;
  handler.onResumeLoop();
  app.fire('postrender');
  assert.equal(canvas.style.visibility,'hidden');
  document.hidden=false;
  handler.onResume();
  assert.equal(app.renderNextFrame,true);
  app.fire('postrender');
  assert.deepEqual(changes,[[false,true],[true,false]]);
  assert.equal(canvas.style.visibility,'visible');
  handler.onLost();
  handler.onResumeLoop();
  surface.dispose();
  assert.equal(canvas.style.visibility,'visible');
  assert.equal(app.hasEvent('postrender'),false);
  assert.equal(handler,null);
});

test('a slow restoration prompt is optional, cancellable and never ends recovery',async()=>{
  const app=Object.assign(new EventHandler(),{graphicsDevice:{canvas:{style:{}}}});
  const changes=[];
  let handler,reminder;
  const watch=adapter('surface.js','watchPresentation',{
    document:{hidden:false},async prewarmShaders(){},
    attachContextLossHandler(_,h){handler=h;return {dispose(){}};},
    setTimeout(fn,delay){assert.equal(delay,10000);reminder=fn;return 1;},
    clearTimeout(id){if(id===1)reminder=null;}
  });
  const ready=new AbortController().signal;
  const basic=watch(app,ok=>changes.push(ok));
  await basic.prepare(ready,()=>{});
  handler.onLost();
  assert.equal(reminder,undefined);
  handler.onResumeLoop();app.fire('postrender');
  basic.dispose();
  const duel=watch(app,ok=>changes.push(ok),{onSlowRestore:()=>changes.push('waiting')});
  await duel.prepare(ready,()=>{});
  handler.onLost();reminder();
  handler.onResumeLoop();
  assert.equal(duel.blocked,true);
  app.fire('postrender');
  assert.deepEqual(changes,[false,true,false,'waiting',true]);
  assert.equal(reminder,null);
  assert.equal(duel.blocked,false);
  handler.onLost();duel.dispose();
  assert.equal(reminder,null);
});

test('startup interrupted during staging waits for the real opening frame or cancellation',async()=>{
  for(const cancel of [false,true]){
    const controller=new AbortController(),events=[];
    const device={canvas:{style:{}},contextLost:false};
    const app=Object.assign(new EventHandler(),{graphicsDevice:device});
    let handler;
    const watch=adapter('surface.js','watchPresentation',{
      document:{hidden:false},
      async prewarmShaders(){device.contextLost=true;handler.onLost();},
      attachContextLossHandler(_,h){handler=h;return {dispose(){}};}
    });
    const surface=watch(app,()=>assert.fail('startup must remain paused'));
    const ready=surface.prepare(controller.signal,()=>events.push('opening')).then(()=>events.push('settled'));
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(events,[]);
    if(cancel)controller.abort();
    else{
      device.contextLost=false;
      handler.onResumeLoop();
      assert.deepEqual(events,['opening']);
      app.fire('postrender');
    }
    await ready;
    assert.deepEqual(events,cancel?['settled']:['opening','settled']);
    surface.dispose();
  }
});

test('cancel loading when a verified asset length changes',async()=>{
  const {readAsset}=await import(new URL('asset-stream.js',project));
  const api={readArrayBuffer:async()=>new ArrayBuffer(7)};
  const abort=new AbortController();
  await assert.rejects(readAsset(api,'asset',{byteLength:8},abort.signal));
  abort.abort();
  await assert.rejects(readAsset(api,'asset',{byteLength:7},abort.signal));
});

test('PlayCanvas forwards keyboard events to the active game only',async()=>{
  const {bindKeyboard}=await import('../standard-study-games/car-parking-3d-playcanvas/game-keyboard.js');
  const target=new EventTarget(),life=new AbortController(),received=[];
  globalThis.document=new EventTarget();
  globalThis.window=new EventTarget();
  try{
    bindKeyboard(life.signal,event=>{
      event.preventDefault();
      received.push(event);
    },event=>received.push(event),target);
    const key=type=>Object.assign(new Event(type,{cancelable:true}),{key:'w',code:'KeyW',keyCode:87});
    const down=key('keydown'),up=key('keyup');
    assert.equal(target.dispatchEvent(down),false);
    target.dispatchEvent(up);
    life.abort();
    assert.equal(target.dispatchEvent(key('keydown')),true);
    assert.deepEqual(received,[down,up]);
  }finally{
    delete globalThis.document;
    delete globalThis.window;
  }
});

test('world labels reuse slots without retaining stale taps or rewriting stationary transforms',()=>{
  const nodes=[];
  let writes=0,reads=0;
  const container={
    append(node){nodes.push(node);},
    getBoundingClientRect(){reads++;return {left:12,top:18,width:360,height:600};},
    replaceChildren(){nodes.length=0;}
  };
  const document={createElement:()=>({dataset:{},style:{set transform(_){writes++;}}})};
  const labels=adapter('../crystal-arena-3d-playcanvas/src/rendering/world-labels.js','createWorldLabels',
    {document,Vec3})(container);
  const camera={worldToScreen:(point,out)=>out.copy(point)};
  function show(x,kind,id){
    labels.begin(camera,360,600);
    labels.label('START',20,140,1,'core');
    labels.label('A',x,220,1,'neutral',kind,id);
    labels.finish();
  }
  show(147.1,'attack','first');
  show(147.2,'attack','first');
  assert.equal(writes,2);
  assert.equal(reads,0);
  assert.deepEqual(labels.pick(159,238),{kind:'attack',id:'first'});
  assert.equal(reads,1);
  assert.equal(labels.pick(32,158),null);
  show(700,'attack','first');
  assert.equal(nodes[1].hidden,true);
  assert.equal(labels.pick(159,238),null);
  show(147,'holder','second');
  assert.equal(nodes.length,2);
  assert.equal(nodes[1].hidden,false);
  assert.deepEqual(labels.pick(159,238),{kind:'holder',id:'second'});
  labels.begin(camera,640,360);
  labels.golem({letter:'B',id:'third'},{x:208,z:6,hitsLeft:4},false);
  labels.finish();
  assert.equal(nodes[0].textContent,'B·4');
  labels.hide();
  assert.equal(labels.pick(159,238),null);
  labels.clear();
  assert.equal(nodes.length,0);
});

test('crowded arenas reserve labels for nearby targets before distant badges and clear old taps',()=>{
  const nodes=[];
  const document={createElement:()=>({dataset:{},style:{}})};
  const labels=adapter('../crystal-arena-3d-playcanvas/src/rendering/world-labels.js','createWorldLabels',
    {document,Vec3})({
      append(node){nodes.push(node);},
      getBoundingClientRect(){return {left:0,top:0,width:360,height:600};}
    });
  const camera={worldToScreen:(p,out)=>out.set(180+p.x*10,200,1)};
  labels.begin(camera,360,600,{x:0,z:0},100);
  labels.golem({letter:'A',id:'far'},{x:0,z:10,hitsLeft:5},false);
  labels.golem({letter:'B',id:'close'},{x:0,z:3.4,hitsLeft:3},false);
  labels.label('C',10,1,10,'core','holder','third');
  labels.label('D',11,1,10,'core','holder','fourth');
  labels.finish();
  assert.deepEqual(nodes.map(node=>node.textContent),['B·3','C']);
  assert.deepEqual(labels.pick(180,200),{kind:'attack',id:'close'});
  assert.deepEqual(labels.pick(280,200),{kind:'holder',id:'third'});
  labels.hide();
  assert.equal(labels.pick(280,200),null);
  labels.begin(camera,360,600,{x:0,z:10},100);
  labels.golem({letter:'A',id:'far'},{x:0,z:10,hitsLeft:5},true);
  labels.finish();
  assert.equal(nodes[0].textContent,'A · 5/5');
  assert.deepEqual(labels.pick(180,200),{kind:'attack',id:'far'});
  assert.equal(labels.pick(280,200),null);
});

test('native instance buffers grow once, preserve wheel pivots and skip stationary uploads',async()=>{
  const {NullGraphicsDevice,MeshInstance,Mesh,StandardMaterial,GraphNode}=await import('playcanvas');
  const {createInstances}=await import(new URL('native-instances.js',project));
  const device=new NullGraphicsDevice(),mat=new StandardMaterial();
  const model=new MeshInstance(new Mesh(device),mat,new GraphNode());
  const initial=device.buffers.size;
  const batch=createInstances(device,model);
  function draw(moving=false){
    for(let i=0;i<17;i++)batch.addZ(i,4,1,2,3,4,Math.PI/2,moving&&i===1?0:Math.PI/2);
    return batch.flush();
  }
  try{
    assert.equal(draw(),true);
    assert.equal(model.instancingCount,17);
    assert.equal(device.buffers.size,initial+1);
    const data=new Float32Array(model.instancingData.vertexBuffer.lock());
    assert.ok(Math.abs(data[12]+.5*data[8])<1e-6);
    assert.ok(Math.abs(data[13]+.5*data[9]-4)<1e-6);
    assert.ok(Math.abs(data[14]+.5*data[10]-3)<1e-6);
    assert.equal(draw(),false);
    assert.equal(draw(true),true);
    assert.equal(batch.flush(),true);
    assert.equal(model.visible,false);
    assert.equal(batch.flush(),false);
    assert.equal(draw(true),true);
  }finally{
    batch.dispose();assert.equal(device.buffers.size,initial);
    model.destroy();mat.destroy();device.destroy();
  }
});

test('changing visible road tiles reuses storage and parked batches survive idle frames',async()=>{
  const {AppBase,AppOptions,NullGraphicsDevice,RenderComponentSystem}=await import('playcanvas');
  const {createBatches}=await import(new URL('playcanvas-batches.js',project));
  const device=new NullGraphicsDevice(),app=new AppBase(device.canvas);
  app.init(Object.assign(new AppOptions(),{graphicsDevice:device,devtools:false,componentSystems:[RenderComponentSystem]}));
  const tile={
    points:new Float32Array([-.5,-.5,0,.5,-.5,0,0,.5,0]),
    directions:new Float32Array([0,0,1,0,0,1,0,0,1]),indices:new Uint16Array([0,1,2])
  };
  const batches=createBatches(app,{base:{slab:tile,marker:tile}});
  const matrix=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  const paint=['#888888'];
  function draw(count,marker=false){
    batches.begin(matrix,{lod:Infinity,texture:false},{height:400});
    for(let i=0;i<count;i++)batches.model(i*.1,0,0,.1,.1,.01,paint,0,'slab',3,{surface:2});
    if(marker)batches.model(0,0,0,.1,.1,.1,paint,0,'marker',1);
    return batches.flush();
  }
  try{
    draw(3);
    const mesh=app.root.findByName('Ground').render.meshInstances[0].mesh;
    const vertices=mesh.vertexBuffer,indices=mesh.indexBuffer[0];
    assert.equal(mesh.primitive[0].count,9);
    const restore=batches.stageVariants([['marker',paint,1]]);
    const marker=app.root.findByName('Scene copies').render.meshInstances[0];
    const buffer=marker.instancingData.vertexBuffer;
    restore();
    assert.equal(marker.visible,false);
    draw(1);
    assert.equal(mesh.primitive[0].count,3);
    for(let frame=0;frame<200;frame++)assert.equal(draw(1).changed,false);
    assert.equal(draw(6,true).groups,2);
    assert.equal(mesh.primitive[0].count,18);
    assert.equal(mesh.vertexBuffer,vertices);
    assert.equal(mesh.indexBuffer[0],indices);
    assert.equal(marker.visible,true);
    assert.equal(marker.instancingData.vertexBuffer,buffer);
    batches.begin(matrix,{lod:Infinity,texture:false},{height:400});
    assert.equal(batches.visible(1.05,0,0,.1),true);
    assert.equal(batches.visible(2,0,0,.1),false);
    batches.retainScenery();
    const retained=batches.flush();
    assert.equal(retained.groups,1);
    assert.equal(retained.triangles,6);
    assert.equal(marker.visible,false,'retaining tiles must not freeze a moving actor');
    assert.equal(mesh.primitive[0].count,18);
    assert.equal(draw(2).triangles,2);
  }finally{
    batches.dispose();app.destroy();
  }
});

test('baked scenery preserves alpha and restores the original colors for live shadows',async()=>{
  const {Color,Mesh,NullGraphicsDevice,StandardMaterial}=await import('playcanvas');
  const {createSceneryLight}=await import(new URL('scenery-light.js',project));
  const sun={entity:{up:new Vec3(0,1,0)},color:new Color(1,.95,.88),intensity:1.12,castShadows:false};
  const lighting=createSceneryLight({root:{findComponent:()=>sun},scene:{ambientLight:new Color(.57,.62,.71)}});
  const device=new NullGraphicsDevice(),mesh=new Mesh(device);
  const live=new StandardMaterial(),baked=lighting.configure(new StandardMaterial());
  const original=new Uint8Array([131,82,17,33,131,82,17,66,131,82,17,99]);
  const colors=()=>{
    const data=new Uint8Array(original.length);
    mesh.getColors(data);
    return data;
  };
  try{
    mesh.setPositions([0,0,0,0,0,1,1,0,0]);
    mesh.setNormals([0,1,0,0,-1,0,1,0,0]);
    mesh.setColors32(original);
    mesh.update();
    const instance={mesh,material:live},sync=lighting.prepare(instance,baked,true),lit=colors();
    assert.equal(instance.material,baked);
    assert.equal(baked.useLighting,false);
    assert.ok(lit[0]>lit[4]);
    assert.deepEqual([lit[3],lit[7],lit[11]],[33,66,99]);
    for(let i=0;i<3;i++){
      sun.castShadows=true;sync();
      assert.equal(instance.material,live);
      assert.deepEqual(colors(),original);
      sun.castShadows=false;sync();
      assert.deepEqual(colors(),lit,'repeated switches must not rebake painted vertices');
    }
  }finally{mesh.destroy();live.destroy();baked.destroy();device.destroy();}
});
