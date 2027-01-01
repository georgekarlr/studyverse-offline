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

test('one viewport applies mobile limits in place across rotation and profile changes',()=>{
  let observers=0,binds=0,subscriptions=0,passes=0,resize,limits,aa,profile,updates=0;
  const canvas={clientWidth:800,clientHeight:600,style:{}};
  const app={graphicsDevice:{canvas,maxSamples:4}};
  const open=adapter('surface.js','createSurface',{
    CameraFrame:class{constructor(){passes++;}destroy(){passes--;}},
    onPerformanceProfileChange(listener){
      profile=listener;
      listener({tier:'medium'});
      return ()=>{profile=null;};
    },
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
  const surface=open(app,{}, {maxDpr:1.6,pixels:1200000});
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
  profile({tier:'low'});
  assert.equal(surface.size.width,800);
  assert.equal(limits.maxDpr,1);
  assert.equal(limits.maxPixels,960*540);
  resize(3840,2160);
  assert.equal(surface.size.width,960);
  assert.equal(surface.size.cssWidth,3840);
  surface.configure(2000000);
  assert.equal(limits.maxPixels,960*540);
  profile({tier:'high'});
  assert.equal(limits.maxPixels,2000000);
  assert.equal(limits.maxDpr,1.6);
  resize(640,480);
  assert.equal(surface.size.width,1024);
  aa('high');
  surface.dispose();surface.dispose();
  assert.equal(profile,null);
  assert.deepEqual([observers,subscriptions,passes,binds],[0,0,0,1]);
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

test('independent GPU skins share rigid geometry and preserve sampled positions',async()=>{
  const {NullGraphicsDevice,MeshInstance,StandardMaterial,GraphNode}=await import('playcanvas');
  const {createSkin}=await import('../standard-study-games/crystal-arena-3d-playcanvas/src/native-skin.js');
  const device=new NullGraphicsDevice(),material=new StandardMaterial();
  const geometry={radius:4,indices:new Uint16Array([0,1,2]),vertices:new Float32Array([
    1,2,3, 0,1,0, 0,0,0,0, 0,1,0, 0,1,0, 0,0,0,0, 1,0,0, 0,1,0, 0,0,0,0
  ])};
  const p=new Float32Array(32);
  p.set([0,0,4,1, 0,3,0,2, -2,0,0,3]);
  p.set([1,.5,.25],24);
  const first=createSkin(device,geometry);
  first.update(p);
  const second=createSkin(device,geometry,false,first.template);
  const instances=[first,second].map(s=>{
    const m=new MeshInstance(s.mesh,material,new GraphNode());
    s.bind(m);
    return m;
  });
  try{
    const [a,b]=instances;
    assert.equal(a.mesh,b.mesh);
    assert.notEqual(a.skinInstance.boneTexture,b.skinInstance.boneTexture);
    const vertices=new Float32Array(9);
    a.mesh.getPositions(vertices);
    const transformed=instance=>{
      const m=instance.skinInstance.matrixPalette;
      return [0,4,8].map(i=>m[i]*vertices[0]+m[i+1]*vertices[1]+m[i+2]*vertices[2]+m[i+3]);
    };
    const buffer=a.mesh.vertexBuffer;
    p[3]=-1;second.update(p);
    assert.deepEqual(transformed(a),[13,8,1]);
    assert.deepEqual(transformed(b),[11,8,1]);
    assert.equal(buffer,b.mesh.vertexBuffer);
  }finally{
    for(const m of instances)m.destroy();
    material.destroy();device.destroy();
  }
});
