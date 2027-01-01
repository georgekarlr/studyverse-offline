import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {guardianPacing} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-difficulty.js';
import {createArenaFixedClock} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-fixed-clock.js';
import {createFramePacing} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-frame-pacing.js';
import {createArenaPresentationClock} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-presentation-clock.js';
import {createFrameTelemetry} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-frame-telemetry.js';
import {joystickResponse} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-input-response.js';
import {cameraRelativeMovement} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-camera.js';
import {beginMatrixFrame,endMatrixFrame,transform,multiply} from '../study-session-games/boss-arena-3d-playcanvas/src/math3d.js';
import {GraphNode,Mat4} from 'playcanvas';
import {createVisibility} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-visibility.js';
import {createEncounter} from '../study-session-games/boss-arena-3d-playcanvas/src/encounter-state.js';
import {getVisualBudget} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-art.js';
import {createArenaMotion} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-motion.js';
import {ANIMATION_DATA} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-animation-data.js';
import {createPoseClip} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-pose-clip.js';
import {playerCastPose,PLAYER_COMBO} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-combo.js';
import {decodeMeshLibrary} from '../tools/validate-boss-models.mjs';
import {BASE_NAMES} from '../study-session-games/boss-arena-3d-playcanvas/src/arena-mesh-library.js';
import {consolidateMeshes,generatedAnimation,hudSvg,generatedRigidLocal} from '../tools/boss-arena-presentation-authoring.mjs';
const game=new URL('../study-session-games/boss-arena-3d-playcanvas/',import.meta.url);
const near=(a,b,eps=1e-7)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);
const bytes=async path=>{const b=await readFile(new URL(path,game));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);};
test('fixed simulation caps stalls at three ticks and resets on pause',()=>{
 const c=createArenaFixedClock();
 let ticks=0;
 const tick=dt=>{near(dt,1/60);ticks++;};
 c.advance(.2,true,tick);
 assert.equal(ticks,3);
 near(c.discarded(),.15);
 near(c.debt(),0);
 c.advance(1/40,true,tick);
 assert.equal(ticks,4);
 near(c.alpha(),.5);
 c.advance(1,false,tick);
 assert.equal(c.steps(),0);
 near(c.debt(),0);
 near(c.discarded(),0);
});
test('display cadence at 60, 90, 120 Hz',()=>{for(const [hz,expected] of [[60,60],[90,90],[120,120]]){const p=createFramePacing();let count=0;for(let i=0;i<hz*3;i++)if(p.shouldRender(i*1000/hz,{active:true})&&i>=hz)count++;near(count/2,expected,1.1);}});
test('render interpolation never mutates actors and snaps blink',()=>{const p={x:0,z:0,heading:3.1},b={x:0,z:2,heading:0},c=createArenaPresentationClock(p,b);c.begin();p.x=.1;p.heading=-3.1;c.end(1/60);near(c.sample(.5).player.x,.05);assert.ok(Math.abs(c.sample(.5).player.heading)>3);assert.equal(p.x,.1);c.begin();b.x=4;c.end(2/60);assert.equal(c.sample(.25).boss.x,4);c.snap(2/60);assert.equal(c.sample(0).player.x,.1);});
test('joystick dead zone, full input and camera-relative normalization',()=>{near(joystickResponse(2,0,100,100).x,0);near(joystickResponse(34,0,100,100).x,1);near(joystickResponse(17,0,100,100).x,(.5-.09)/.91);const d=joystickResponse(40,40,100,100);near(Math.hypot(d.x,d.z),1);const m=cameraRelativeMovement(1,0,Math.PI/2);near(m.x,0);near(m.z,-1);});
test('maximum ordinary walking speed preserved',()=>{const player={x:0,z:0,heading:0},boss={x:0,z:-8,heading:0},m=createArenaMotion({player,boss,onHit:()=>true,onDamage:()=>true,guardianReady:()=>false});for(let i=0;i<60;i++)m.step(1/60,{x:1,z:0});const x=player.x;for(let i=0;i<30;i++)m.step(1/60,{x:1,z:0});near(player.x-x,2.5);});
test('matrix pool reuse and affine multiplication',()=>{beginMatrixFrame();let a;try{a=transform(1,2,3);const b=transform(4,5,6),m=multiply(a,b);assert.deepEqual(Array.from(m.slice(12)),[5,7,9,1]);}finally{endMatrixFrame();}beginMatrixFrame();try{assert.equal(transform(3,4,5),a);}finally{endMatrixFrame();}});
test('PlayCanvas sphere and box tests keep partially visible actors and scenery',()=>{
 const f=createVisibility(),camera=new GraphNode();
 camera.camera={projectionMatrix:new Mat4()};
 f.update(camera);
 assert.equal(f.visibleSphere(0,0,0,.1),true);
 assert.equal(f.visibleSphere(2,0,0,.1),false);
 assert.equal(f.visibleSphere(1.1,0,0,.2),true);
 assert.equal(f.visibleActor(transform(1.4,0,0,1,3,1),.2),true);
 const bounds={min:[.9,0,0],max:[2,1,1]};
 assert.equal(f.visibleBox(bounds),true);
 camera.setPosition(-2,0,0);
 f.update(camera);
 assert.equal(f.visibleBox(bounds),false);
});
test('telemetry captures spike and discarded time',()=>{const t=createFrameTelemetry();for(let i=0;i<19;i++)t.record(16.7,3,0);t.record(200,12,100);const v=t.view();assert.equal(v.max,200);assert.equal(v.dropped,100);assert.equal(v.worstCpu,12);assert.equal(v.frames,20);});
test('the scene only budgets geometry, particles and maximum pixels',()=>{
 assert.equal(createEncounter().setQuality,undefined);
 assert.deepEqual(getVisualBudget(),{detail:1,particles:8,pixels:1200000});
});
test('packed clips and HUD are reproducible',async()=>{assert.equal(await readFile(new URL('src/arena-animation-data.js',game),'utf8'),generatedAnimation());assert.equal(await readFile(new URL('assets/celestial-hud.svg',game),'utf8'),hudSvg());});
test('valid GLBs and consolidated geometry exactly match offline authoring',async()=>{const base=decodeMeshLibrary(await bytes('assets/celestial-base.glb'),BASE_NAMES);assert.equal(Object.keys(base).length,29);for(const [name,m] of Object.entries(consolidateMeshes(base))){assert.deepEqual(base[name].vertices,m.vertices);assert.deepEqual(base[name].indices,m.indices);}});
test('packed cast track retains the original interpolation and combo rules',()=>{assert.equal(PLAYER_COMBO.length,5);const keys=ANIMATION_DATA.comboKeys;for(const [i,clip] of ANIMATION_DATA.combo.entries()){const frames=clip.times.map((at,j)=>({at,value:Object.fromEntries(keys.map((k,l)=>[k,clip.values[j*keys.length+l]]))})),old=createPoseClip(keys,frames);for(let j=0;j<=100;j++){const a=old.sample(j/100),b=playerCastPose(i,j/100);for(const k of keys)near(a[k],b[k]);}}});

test('active display never skips a callback after a stall; idle is throttled',()=>{const p=createFramePacing();let now=0;for(let i=0;i<50;i++)assert.equal(p.shouldRender(now+=1000/120,{active:true}),true);assert.equal(p.shouldRender(now+=130,{active:true}),true);for(let i=0;i<20;i++)assert.equal(p.shouldRender(now+=1000/120,{active:true}),true);assert.equal(p.shouldRender(now+=1,{active:false}),true);assert.equal(p.shouldRender(now+=10,{active:false}),false);assert.equal(p.shouldRender(now+=125,{active:false}),true);});
test('telemetry separates frame, simulation, HUD, callback and backlog measurements',()=>{const t=createFrameTelemetry();t.record(80,4,1,8,2,65,35);const v=t.view();assert.equal(v.worstCpu,4);assert.equal(v.worstSimulation,8);assert.equal(v.worstHud,2);assert.equal(v.worstCallback,65);assert.equal(v.maxDebt,35);assert.equal(v.longFrames,1);t.reset();assert.equal(t.view(),null);});
test('guardian difficulty pacing is immutable and reused',()=>{const a=guardianPacing('Hard',2),b=guardianPacing('Hard',2);assert.equal(a,b);assert.ok(Object.isFrozen(a));assert.notEqual(a,guardianPacing('Hard',3));});
test('game has no audio source, audio runtime or sound settings',async()=>{const files=await readdir(new URL('src/',game));assert.ok(!files.some(n=>/audio/i.test(n)));for(const name of files.filter(n=>n.endsWith('.js'))){const source=await readFile(new URL('src/'+name,game),'utf8');assert.ok(!/AudioContext|createArenaAudio|audio[.]cue|Mute sound|Ambient sound|Sound volume|new Audio[(]/.test(source),name+' still contains audio runtime');}});

test('gait interpolation follows actor movement and wraps phase',()=>{const p={x:0,z:0,heading:0},b={x:0,z:2,heading:0},clock=createArenaPresentationClock(p,b);clock.snap(0,{moving:.2,bossMoving:.4,heroGaitPhase:.98,gaitPhase:.2});clock.begin();p.x=.1;clock.end(1/60,{moving:.8,bossMoving:.6,heroGaitPhase:.02,gaitPhase:.3});const v=clock.sample(.5);near(v.player.x,.05);near(v.moving,.5);near(Math.min(v.heroGaitPhase,1-v.heroGaitPhase),0);near(v.gaitPhase,.25);});

test('baked rigid transforms regenerate exactly',async()=>{assert.equal(await readFile(new URL('src/arena-rigid-local-data.js',game),'utf8'),generatedRigidLocal());const {RIGID_LOCAL_ROWS}=await import('../study-session-games/boss-arena-3d-playcanvas/src/arena-rigid-local-data.js');assert.equal(RIGID_LOCAL_ROWS.length,124);assert.ok(RIGID_LOCAL_ROWS.every(m=>m.length===16&&m.every(Number.isFinite)&&m[15]===1));assert.deepEqual(RIGID_LOCAL_ROWS[50],[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);});
test('Current PlayCanvas camera projection controls visibility before the render pass',()=>{
 const camera=new GraphNode(),f=createVisibility();
 camera.camera={projectionMatrix:new Mat4().setPerspective(60,1,.1,512)};
 camera.setPosition(0,0,5);
 f.update(camera);
 const edge=5/Math.sqrt(3);
 assert.ok(f.visibleSphere(edge-.1,0,0,.01));
 assert.ok(!f.visibleSphere(edge+.1,0,0,.01));
 assert.ok(!f.visibleSphere(0,0,6,.01));
 camera.camera.projectionMatrix.setPerspective(60,2,.1,512);
 f.update(camera);
 assert.ok(f.visibleSphere(edge+.1,0,0,.01));
 camera.lookAt(5,0,5);
 f.update(camera);
 assert.ok(f.visibleSphere(5,0,5,.01));
 assert.ok(!f.visibleSphere(0,0,0,.01));
});

test('settings transaction batches edits and prepares exactly once before resuming',async()=>{
 const {createSettingsTransition}=await import('../study-session-games/boss-arena-3d-playcanvas/src/arena-settings-transition.js'),s=createSettingsTransition(),calls=[];
 s.begin({quality:'High',gpuTiming:false,detailedHud:false});s.edit({quality:'Ultra'});s.edit({quality:'Medium',detailedHud:true});s.edit({gpuTiming:true});s.edit({gpuTiming:false});
 const hooks={ready:true,apply:(v,k)=>calls.push(['apply',v,k]),prepare:()=>calls.push(['prepare']),finish:()=>calls.push(['finish'])};
 s.advance(hooks);assert.deepEqual(calls,[]);assert.equal(s.request(),true);assert.equal(s.request(),false);assert.equal(s.edit({quality:'High'}),false);
 s.advance({...hooks,ready:false});assert.deepEqual(calls,[]);s.advance(hooks);assert.deepEqual(calls,[['apply',{quality:'Medium',gpuTiming:false,detailedHud:true},['quality','detailedHud']]]);s.advance(hooks);assert.equal(s.phase(),'settle');s.advance(hooks);assert.equal(s.phase(),'finish');s.advance(hooks);assert.deepEqual(calls.map(x=>x[0]),['apply','prepare','finish']);assert.equal(s.phase(),'closed');
});
test('settings preparation restarts after a graphics interruption and cancels safely',async()=>{
 const {createSettingsTransition}=await import('../study-session-games/boss-arena-3d-playcanvas/src/arena-settings-transition.js'),s=createSettingsTransition(),calls=[];const h={ready:true,apply:()=>calls.push('apply'),prepare:()=>calls.push('prepare'),finish:()=>calls.push('finish')};
 s.begin({quality:'High'});s.request();s.advance(h);s.advance(h);s.invalidatePreparation();assert.equal(s.phase(),'prepare');s.advance({...h,ready:false});s.advance(h);s.advance(h);s.advance(h);assert.deepEqual(calls,['apply','prepare','prepare','finish']);
 s.begin({quality:'High'});s.edit({quality:'Medium'});s.cancel();s.advance(h);assert.equal(s.phase(),'closed');assert.equal(s.view(),null);
});
test('controller draft clamps preferences without writing live DOM',async()=>{
 const {createControlSettings,createControlDraft}=await import('../study-session-games/boss-arena-3d-playcanvas/src/arena-control-settings.js');let writes=0;
 const root={style:{setProperty(){writes++;}},classList:{toggle(){writes++;}}};const applied=createControlSettings(root),before=writes,draft=createControlDraft(applied.view());
 draft.set({size:120,sensitivity:200});draft.set({opacity:75});assert.equal(writes,before);assert.equal(applied.view().size,100);assert.equal(draft.view().sensitivity,140);applied.set(draft.view());assert.ok(writes>before);assert.equal(applied.view().size,120);const after=writes;applied.set(draft.view());assert.equal(writes,after);
});
test('costumes and effects only include reachable detail levels',async()=>{
 const {COMPOSITE_FILES,decodeCompositeAsset}=await import('../study-session-games/boss-arena-3d-playcanvas/src/arena-composite-format.js');
 let size=0;
 for(const [kind,file] of Object.entries(COMPOSITE_FILES)){
   const asset=decodeCompositeAsset(await bytes('assets/'+file),kind);
   for(const key of Object.keys(asset.variants))assert.doesNotMatch(key,/base:2:|high:2:/);
   if(asset.bodyDescriptor)size+=asset.bodyDescriptor.bytes;
   if(kind==='environment')assert.ok(asset.chunks.every(chunk=>chunk.groups.every(group=>!group[2])));
 }
 assert.equal(size,6002568);
});

test('visibility cache invalidates every exact input change',async()=>{const {createRenderKey}=await import('../study-session-games/boss-arena-3d-playcanvas/src/arena-render-cache.js'),key=createRenderKey(3);assert.equal(key.matches(1,2,3),false);assert.equal(key.matches(1,2,3),true);assert.equal(key.matches(1,2,3.0001),false);key.reset();assert.equal(key.matches(1,2,3.0001),false);});
test('rolling renderer stage metrics retain worst separate costs',()=>{const t=createFrameTelemetry();t.record(16,4,0,1,1,16,0,{visibilityMs:.25,assemblyMs:2,submissionMs:1});t.record(33,8,0,1,1,33,0,{visibilityMs:.5,assemblyMs:1,submissionMs:4});const v=t.view();near(v.worstVisibility,.5);near(v.worstAssembly,2);near(v.worstSubmission,4);});

test('fixed diagonal affine path matches the original matrix product',async()=>{const {multiplyFixed}=await import('../study-session-games/boss-arena-3d-playcanvas/src/math3d.js'),{RIGID_LOCAL_ROWS}=await import('../study-session-games/boss-arena-3d-playcanvas/src/arena-rigid-local-data.js');const parent=transform(1,2,3,1.2,.8,1.1,.45,-.2,.1);for(const row of RIGID_LOCAL_ROWS){const local=new Float32Array(row),diag=local[1]===0&&local[2]===0&&local[4]===0&&local[6]===0&&local[8]===0&&local[9]===0;const actual=multiplyFixed(parent,local,diag),expected=multiply(parent,local);for(let i=0;i<16;i++)near(actual[i],expected[i],1e-6);}});

test('transparent shield uses a texture-free GLB and separate validated R8 mask',async()=>{
 const {buildShieldGlb,buildShieldMask}=await import('../tools/boss-arena-shield-authoring.mjs'),{decodeShieldAsset}=await import('../tools/validate-boss-shield.mjs');
 const buffer=await bytes('assets/celestial-shield.glb'),mask=await bytes('assets/celestial-shield-mask.bin'),shell=decodeShieldAsset(buffer,mask);
 assert.deepEqual(new Uint8Array(buffer),buildShieldGlb());assert.deepEqual(new Uint8Array(mask),buildShieldMask());assert.equal(shell.indices.length/3,240);assert.equal(shell.vertices.length/8,152);assert.equal(shell.mask.length,256*256);
 const h=new DataView(buffer),j=h.getUint32(12,true),doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,j)));
 // Session host's conservative GLB import subset has no embedded image or texture references.
 for(const k of ['images','textures','samplers','extensions','extensionsUsed','extensionsRequired'])assert.equal(doc[k],undefined);
 assert.equal(doc.bufferViews.length,2);assert.equal(doc.materials[0].pbrMetallicRoughness.baseColorTexture,undefined);
 assert.ok(shell.mask.some(x=>x===0)&&shell.mask.some(x=>x>=64));
 const corrupt=buffer.slice(0);new DataView(corrupt).setUint16(28+j+doc.bufferViews[1].byteOffset,65535,true);assert.throws(()=>decodeShieldAsset(corrupt,mask));assert.throws(()=>decodeShieldAsset(buffer.slice(0,32),mask));
 const invalidMask=mask.slice(0);new Uint8Array(invalidMask)[0]=255;assert.throws(()=>decodeShieldAsset(buffer,invalidMask));assert.throws(()=>decodeShieldAsset(buffer,mask.slice(0,32)));assert.throws(()=>decodeShieldAsset(buffer));
});
test('shield plan sorts visible shells and reuses the same actor records',async()=>{
 const {createShieldPlan}=await import('../study-session-games/boss-arena-3d-playcanvas/src/arena-shield-visuals.js');
 const plan=createShieldPlan();
 const p={player:{x:0,z:3.8},boss:{x:0,z:-1.8},guardianAegis:{active:true,flash:.5},barrier:1,blockedFlash:0,showGuardian:true,t:1,reducedMotion:false,eye:[0,6,12]};
 const [boss,hero]=plan.select(p).shells;
 assert.equal(boss.actor,p.boss);
 assert.equal(hero.actor,p.player);
 assert.ok(boss.distance>hero.distance);
 assert.equal(plan.select({...p,eye:[0,6,-12]}).shells[0],hero);
 assert.equal(plan.select({...p,showGuardian:false,barrier:0}).shells.length,0);
 assert.equal(createShieldPlan(()=>false).select(p).shells.length,0);
});

test('all composed PlayCanvas models decode with their packaged motion data',async()=>{
 const {COMPOSITE_FILES,decodeCompositeAsset}=await import('../study-session-games/boss-arena-3d-playcanvas/src/arena-composite-format.js');
 for(const [kind,name] of Object.entries(COMPOSITE_FILES)){
  const asset=decodeCompositeAsset(await bytes('assets/'+name),kind);
  assert.ok(asset.vertices.length>0,kind);
  assert.equal(Boolean(asset.motion),kind!=='environment',kind);
 }
});
test('composed fixed part vertices retain original joint-space positions within encoding precision',async()=>{
 const {COMPOSITE_FILES,decodeCompositeAsset,COMPOSITE_STRIDE}=await import('../study-session-games/boss-arena-3d-playcanvas/src/arena-composite-format.js'),{RIGID_LOCAL_ROWS}=await import('../study-session-games/boss-arena-3d-playcanvas/src/arena-rigid-local-data.js');
 const base=decodeMeshLibrary(await bytes('assets/celestial-base.glb'),BASE_NAMES),a=decodeCompositeAsset(await bytes('assets/'+COMPOSITE_FILES.hero),'hero'),v=a.variants['base:1:0'],source=base[v.shapes[0]],m=RIGID_LOCAL_ROWS[v.locals[0]],idx=a.indices[v.offset],j=source.indices[0]*6,dv=new DataView(a.vertices.buffer,a.vertices.byteOffset,a.vertices.byteLength);
 for(let k=0;k<3;k++){const expected=m[k]*source.vertices[j]+m[k+4]*source.vertices[j+1]+m[k+8]*source.vertices[j+2]+m[k+12],actual=dv.getInt16(idx*COMPOSITE_STRIDE+k*2,true)/32767*8;near(actual,expected,.00013);}
});

test('action telemetry retains overlapping groups beyond the recent frame ring and resets',async()=>{
 const {createFrameTelemetry,frameActionMask}=await import('../study-session-games/boss-arena-3d-playcanvas/src/arena-frame-telemetry.js');
 const t=createFrameTelemetry(),mask=frameActionMask({guardianAction:{kind:'blink_travel'}},{summons:[{state:'appear'}],phaseTransition:.5});
 t.record(64,8,0,2,0,64,20,{assemblyMs:4,submissionMs:3,draws:18,uploadBytes:1024,instanceGrowth:1},mask);
 for(let i=0;i<620;i++)t.record(16,1,0);
 const a=t.actions();assert.equal(a.find(v=>v.label==='Blink').worst,64);assert.equal(a.find(v=>v.label==='Summon / convergence').longFrames,1);assert.equal(a.find(v=>v.label==='Familiar active').growth,1);assert.equal(t.view().max,16);t.reset();assert.deepEqual(t.actions(),[]);
});
test('CPU budget preserves two ticks and never replays discarded input',()=>{
 const c=createArenaFixedClock();
 let total=0;
 const tick=dt=>{total+=dt;};
 c.advance(.1,true,tick,()=>false);
 assert.equal(c.steps(),2);
 near(c.discarded(),4/60);
 near(c.debt(),0);
 c.advance(0,true,tick);
 assert.equal(c.steps(),0);
 near(total,2/60);
});
test('movement dock scales independently of skill buttons and reserves space for the action dock',async()=>{
 const css=await readFile(new URL('src/arena-ux.css',game),'utf8');
 assert.ok(css.includes('--ba-joystick-size:clamp(96px,24cqw,148px)'));
 assert.ok(css.includes('--ba-joystick-size:100px')&&css.includes('--ba-joystick-size:94px'));
 assert.ok(css.includes('flex:0 1 auto;')&&css.includes('grid-template-columns:minmax(0,1fr)'));
 assert.ok(css.includes('.ba-root .ba-stick{width:100%;min-width:0;max-width:100%;height:auto;aspect-ratio:1}'));
 assert.ok(!css.includes('.ba-root .ba-stick{width:78px}')&&!css.includes('.ba-left-dock{width:92px}'));
 for(const size of [94,96,100,148]){near(joystickResponse(size*.34,0,size,size).x,1);near(joystickResponse(size*.02,0,size,size).x,0);}
});


test('one attack has fixed simulation timing, one hit and no combo queue even when awakened',()=>{
 for(const tempo of [1,1.2,1.25]){
  const player={x:0,z:2,heading:0},boss={x:0,z:0,heading:0};let hits=0;
  const m=createArenaMotion({player,boss,onHit:()=>{hits++;return true;},onDamage:()=>true,guardianReady:()=>false,getPlayerPacing:()=>({move:1,tempo})});
  for(let repeat=0;repeat<3;repeat++){assert.equal(m.attack(),true);assert.equal(m.attack(),false);for(let i=0;i<11;i++)m.step(1/60,{x:0,z:0});assert.equal(hits,repeat);m.step(1/60,{x:0,z:0});assert.equal(hits,repeat+1);assert.equal(m.view().swing.index,0);for(let i=12;i<26;i++)m.step(1/60,{x:0,z:0});assert.equal(m.view().swing,null);assert.equal(hits,repeat+1);}
 }
});

test('Boss telemetry reports median and tail frame cadence',async()=>{
 const {createFrameTelemetry}=await import('../study-session-games/boss-arena-3d-playcanvas/src/arena-frame-telemetry.js');const t=createFrameTelemetry();for(const ms of [10,20,30,40,50])t.record(ms,2,0);const s=t.view();assert.equal(s.p50,30);assert.equal(s.p95,50);assert.equal(s.longFrames,1);
});

