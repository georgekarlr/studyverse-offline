import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {EventHandler} from 'playcanvas';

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

test('one managed viewport, bounded sizes, no idle AA pass and balanced teardown',async()=>{
  let observers=0,binds=0,subscriptions=0,passes=0,resize,settings,aa;
  const canvas={clientWidth:800,clientHeight:600,style:{}};
  const app={graphicsDevice:{canvas,maxSamples:4}};
  const open=adapter('surface.js','createSurface',{
    window:{devicePixelRatio:2},
    CameraFrame:class{constructor(){passes++;}destroy(){passes--;}},
    registerGraphicsEffects(options){
      subscriptions++;
      if(options.antiAliasing)aa=options.antiAliasing;
      else assert.ok(options.cameraFrame);
      return ()=>{subscriptions--;};
    },
    observeViewport(target,callback,opts){
      assert.equal(target,app);assert.equal(++observers,1);binds++;
      settings=opts;
      resize=(width,height)=>callback({width,height,backingWidth:Math.floor(width*opts.maxDpr),backingHeight:Math.floor(height*opts.maxDpr)});
      resize(canvas.clientWidth,canvas.clientHeight);
      return {dispose(){observers--;}};
    }
  });
  const surface=open(app,{}, {maxDpr:1.6,scale:.75,pixels:1200000});
  assert.equal(surface.size.width,960);
  assert.equal(surface.size.cssWidth,800);
  for(let i=0;i<300;i++)surface.configure(.75,1200000);
  assert.equal(binds,1);
  assert.equal(passes,0);
  aa('high');aa('low');
  assert.equal(passes,1);assert.equal(subscriptions,2);
  aa('off');
  assert.equal(passes,0);assert.equal(subscriptions,1);
  canvas.clientWidth=3840;canvas.clientHeight=2160;
  resize(3840,2160);
  await Promise.resolve();
  assert.equal(binds,2);
  assert.ok(settings.maxDimension**2*2160/3840<=1200000);
  aa('high');
  resize(640,480);
  surface.dispose();surface.dispose();
  await Promise.resolve();
  assert.deepEqual([observers,subscriptions,passes,binds],[0,0,0,2]);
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
