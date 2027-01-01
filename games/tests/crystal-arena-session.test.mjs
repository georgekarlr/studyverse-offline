import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createQuestionMode} from '../study-session-games/crystal-arena-3d-playcanvas/src/questions/mode-registry.js';
import {createSessionLayout,validPlayerPosition} from '../study-session-games/crystal-arena-3d-playcanvas/src/gameplay/session-layout.js';
import {boundGolem,resetGolem,moveGolem,createGolemMovement} from '../study-session-games/crystal-arena-3d-playcanvas/src/gameplay/golem-movement.js';
import {createCrystalSystem} from '../study-session-games/crystal-arena-3d-playcanvas/src/gameplay/crystal-system.js';
import {createArenaState} from '../study-session-games/crystal-arena-3d-playcanvas/src/arena-state.js';
import {createSessionRequests,canFinish,canAdvance,requestArenaFinish} from '../study-session-games/crystal-arena-3d-playcanvas/src/session/progression.js';
import {buildSessionAssets} from '../tools/crystal-arena-session-assets-core.mjs';
import {decodeObject} from '../study-session-games/crystal-arena-3d-playcanvas/src/rendering/composite-format.js';
import {OBJECTS,PACKAGES} from '../study-session-games/crystal-arena-3d-playcanvas/src/rendering/asset-manifest.js';
const types=['multiple_choice','multiple_select','matching','ordering','flashcard','fill_blank','short_answer'];
const fixture=(type,n=4)=>{const choices=Array.from({length:n},(_,i)=>({id:'item-'+i,text:'Choice '+i,label:'Label '+i}));return {item_type:type,content:{question:'Question',prompt:'Prompt',options:choices,left:choices,right:choices,choices,front:'Front',back:'Back',blanks:[{placeholder:'Answer'}]}};};
const stateFor=(type,n)=>{const mode=createQuestionMode(fixture(type,n));return {mode,state:createArenaState(mode)};};
function collect(crystals,id){for(let i=0;i<5;i++){const p=crystals.view().find(x=>x.id===id);const r=crystals.strike(p,id);assert.equal(r.kind,i===4?'pickup':'hit');crystals.tick(.5,p);}}
test('layout capacity for 2–100 items in all physical question modes',()=>{
 for(const type of types.slice(0,4))for(let n=2;n<=100;n++){const m=createQuestionMode(fixture(type,n)),l=createSessionLayout(m);assert.equal(l.spawns.length,n);assert.equal(l.holders.length,m.holders.length);assert(l.radius<=20);for(const h of l.holders)assert(Math.hypot(h.x,h.z)<l.waveRadius);}
});
test('spatial neighbours match sequential movement across cell and roster boundaries',()=>{
 const n=100,layout=createSessionLayout(createQuestionMode(fixture('ordering',n)));
 const initial=layout.spawns.map((point,slot)=>{
  const c={slot,...boundGolem(point,layout,slot)};
  resetGolem(c,0);
  return c;
 });
 const indexed=structuredClone(initial),step=createGolemMovement(layout,n);
 // Keep a reference scan in tests only. Each move sees earlier moves in the same step.
 function reference(world,p,t,dt){
  for(const c of world){
   let dx=0,dz=0;
   for(const other of world){
    const x=c.x-other.x,z=c.z-other.z,d=x*x+z*z;
    if(d<=1e-6||d>=1.15*1.15)continue;
    const r=Math.sqrt(d),weight=(1.15-r)/r;
    dx+=x*weight;dz+=z*weight;
   }
   moveGolem(c,p,dt,t,layout,dx,dz);
  }
 }
 for(const active of [100,65,64,33,32,31,0,100]){
  const expected=initial.slice(0,active),actual=indexed.slice(0,active);
  for(let i=0;i<12;i++){
   const player={x:2*Math.sin(i/8),z:3};
   // A long step crosses cell boundaries. Query the proposed position.
   const dt=i===7?.7:1/60;
   reference(expected,player,i/60,dt);
   step(actual,player,dt,i/60);
  }
  assert.deepEqual(actual,expected);
 }
});

test('all seven modes and canonical placement serialization',()=>{
 for(const type of types){const {mode,state}=stateFor(type,4),c=state.crystals;assert(!mode.ready(c));const count=mode.needed;for(let i=0;i<count;i++){const id=mode.options[i].id;collect(c,id);assert.equal(c.carried().id,id);assert(c.place(mode.holders[i].id));}assert(mode.ready(c));assert.equal(c.selected().length,count);
 const answer=mode.serialize(c);if(mode.modal)assert.equal(answer,null);else assert.equal(answer.kind,{multiple_choice:'single_choice',multiple_select:'multiple_select',matching:'matching_pairs',ordering:'sequence_order'}[type]);
 }
});
test('single ownership, swap, return, recovery and restore',()=>{
 const {mode,state}=stateFor('multiple_choice',2),c=state.crystals,h=mode.holders[0].id,a=mode.options[0].id,b=mode.options[1].id;collect(c,a);assert(c.place(h));collect(c,b);assert(c.place(h));assert.equal(c.carried().id,a);assert.equal(c.occupant(h).id,b);assert(c.returnCarried());assert.equal(c.carried(),null);assert.equal(c.view().find(x=>x.id===a).owner,'world');assert.equal(mode.serialize(c).choiceId,b);assert.equal(c.resetDeposits(),1);assert.equal(c.selected().length,0);assert(mode.restore({kind:'single_choice',choiceId:a},c));assert.equal(c.occupant(h).id,a);
 const m=stateFor('matching',2),cc=m.state.crystals;collect(cc,m.mode.options[0].id);cc.place(m.mode.holders[0].id);collect(cc,m.mode.options[1].id);assert.equal(cc.resetDeposits(false),1);assert.equal(cc.selected().length,1);assert(!cc.carried());
});
test('holder snapshots and locked targets follow swaps, failed restores and layout replacement',()=>{
 const {mode,state}=stateFor('multiple_select',20),c=state.crystals;
 const [a,b]=mode.options,[first,second]=state.layout.holders;
 const original=state.view().holders;
 assert.equal(state.view().holders,original);
 assert(c.restore([{id:a.id,holderId:first.id},{id:b.id,holderId:second.id}]));
 assert.equal(c.placedCount,2);
 const filled=state.view();
 assert.equal(original[0].occupied,null);
 assert.equal(filled.holders[0].occupied,a.letter);
 assert.equal(filled.holders[filled.crystals[1].holderSlot].id,second.id);
 for(const bad of [{id:b.id,holderId:first.id},{id:a.id,holderId:second.id},{id:'missing',holderId:second.id}]){
  assert.equal(c.restore([{id:a.id,holderId:first.id},bad]),false);
  assert.equal(state.view().holders,filled.holders);
 }
 state.player.x=first.x;state.player.z=first.z;
 assert(state.select('holder',first.id));
 assert.equal(state.interact().kind,'placement');
 assert.equal(c.carried().id,a.id);
 assert.equal(state.view().holders[0].occupied,null);
 assert(c.place(second.id));
 assert.equal(c.carried().id,b.id);
 assert.equal(c.occupant(second.id).id,a.id);
 assert.equal(c.resetDeposits(false),1);
 assert.equal(state.target(),null);
 assert.equal(c.placedCount,1);
 state.replace(createQuestionMode(fixture('multiple_choice',2)));
 assert.equal(state.view().holders.length,1);
 assert.equal(state.crystals.placedCount,0);
 assert.equal(state.crystals.carried(),null);
});
test('full hands block final pickup, not already placed progress',()=>{
 const {mode,state}=stateFor('multiple_select',2),c=state.crystals;collect(c,mode.options[0].id);const id=mode.options[1].id;for(let i=0;i<5;i++){const p=c.view().find(x=>x.id===id);const r=c.strike(p,id);if(i===4)assert.equal(r.kind,'hands_full');c.tick(.5,p);}assert.equal(c.view().find(x=>x.id===id).hitsLeft,1);assert.equal(c.carried().id,mode.options[0].id);
});
test('persistent player and cooldowns on layout change',()=>{
 const {state}=stateFor('multiple_select',100);state.player.x=17;state.player.z=0;assert(state.useSkill('blink'));const cd=state.cooldowns();state.replace(createQuestionMode(fixture('flashcard')));assert.deepEqual(state.cooldowns(),cd);assert(Math.hypot(state.player.x,state.player.z)<=state.layout.radius-.4);const p=validPlayerPosition(state.player,state.layout);assert.deepEqual(p,{x:state.player.x,z:state.player.z});
});
test('host-authoritative eligibility and revision-bound acknowledgment',()=>{
 let current={index:0,total:2,revision:1,item:fixture('multiple_choice'),answer:null,checkMode:'after_answering',encounter:{mode:'completion',pass:1,eligible:false,canAdvance:false},remainingSeconds:null},calls=[],acks=[];
 const ctx={getState:()=>current,submit:(a,r)=>{calls.push(['submit',r,a]);return true;},next:r=>{calls.push(['next',r]);return true;},requestFinish:r=>{calls.push(['finish',r]);return true;},requestExit:()=>true};
 const requests=createSessionRequests(ctx,{onPending(){},onFailure(){assert.fail('unexpected failure');},onState:(s,b,ack)=>acks.push(ack),timeout:1000});
 requests.receive(current);
 const answer={kind:'single_choice',choiceId:'item-0'};
 assert(requests.issue('submit',answer));
 assert(!requests.issue('submit',answer));
 requests.receive({...current,remainingSeconds:10});
 assert.equal(requests.pending(),'submit');
 current={...current,revision:2,answer,encounter:{...current.encounter,canAdvance:true}};
 requests.receive(current);
 assert.equal(acks.at(-1),'submit');
 assert(canAdvance(current));
 assert(!canFinish(current));
 assert(requests.issue('next'));
 current={...current,index:1,revision:3,answer:null,encounter:{...current.encounter,canAdvance:false}};
 requests.receive(current);
 assert.equal(acks.at(-1),'next');
 assert(!canFinish(current));
 current={...current,revision:4,answer,encounter:{...current.encounter,eligible:true}};
 requests.receive(current);
 assert(canFinish(current));
 assert(requests.issue('finish'));
 current={...current,revision:5};
 requests.receive(current);
 assert.equal(acks.at(-1),'finish');
 assert.equal(calls.length,3);
 requests.dispose();
 assert(!canFinish({...current,encounter:undefined}));
 assert(!canAdvance({...current,index:0,encounter:undefined}));
 for(const mode of ['completion','mastery']){const s={...current,encounter:{mode,eligible:false,canAdvance:true}};assert(canAdvance(s));assert(!canFinish(s));assert(canFinish({...s,encounter:{mode,eligible:true,canAdvance:false}}));}
});
test('authored assets decode and match committed bytes',()=>{
 for(const a of buildSessionAssets()){assert.deepEqual(a.desc,OBJECTS[a.name]);const decoded=decodeObject(a.buffer,a.desc);assert(decoded.vertices.length>0);assert.deepEqual(new Uint8Array(a.buffer),new Uint8Array(readFileSync(new URL('../study-session-games/crystal-arena-3d-playcanvas/'+a.path,import.meta.url))));}
});

test('navigation supersedes a pending response and stale modal revisions cannot submit',()=>{
 let current={index:0,total:2,revision:3,item:fixture('multiple_choice'),answer:null,editing:false,encounter:{mode:'mastery',pass:1,eligible:false,canAdvance:false},remainingSeconds:null},calls=0,failures=0;
 const ctx={getState:()=>current,submit:()=>{calls++;return true;},next:()=>true,requestFinish:()=>true,requestExit:()=>true};
 const requests=createSessionRequests(ctx,{onPending(){},onState(){},onFailure(){failures++;},timeout:1000});requests.receive(current);const old=current;assert(requests.issue('submit',{kind:'single_choice',choiceId:'item-0'},old));current={...current,index:1,revision:4};requests.receive(current);assert.equal(requests.pending(),null);assert(!requests.issue('submit',{kind:'single_choice',choiceId:'item-0'},old));assert.equal(calls,1);assert.equal(failures,0);assert(requests.issue('submit',{kind:'single_choice',choiceId:'item-0'},current));requests.dispose();
});


test('session import folder contains only supported runtime source and registered assets',()=>{
 const root=new URL('../study-session-games/crystal-arena-3d-playcanvas/',import.meta.url);
 assert.deepEqual(readdirSync(root).sort(),['assets','scenery-data.js','src','studyverse.game.json']);
 const manifest=JSON.parse(readFileSync(new URL('studyverse.game.json',root),'utf8'));
 assert.equal(manifest.game_type,'study_session');assert.equal(manifest.framework,'vanilla');assert.equal(manifest.entry_file,'src/main.js');
 assert(readFileSync(new URL(manifest.entry_file,root),'utf8').includes('export function renderSession('));
 function check(dir,allowed){for(const entry of readdirSync(dir,{withFileTypes:true})){const child=new URL(entry.name+(entry.isDirectory()?'/':''),dir);if(entry.isDirectory())check(child,allowed);else assert(allowed.test(entry.name),'Unsupported import extension: '+entry.name);}}
 check(new URL('src/',root),/\.(js|css|json)$/i);check(new URL('assets/',root),/\.(bin|svg|glb)$/i);
});


test('session actions use four exclusive grid areas and the responsive layout is loaded last',()=>{
 const root=new URL('../study-session-games/crystal-arena-3d-playcanvas/',import.meta.url);
 const css=readFileSync(new URL('src/styles/controls-layout.css',root),'utf8');
 const hud=readFileSync(new URL('src/styles/hud.css',root),'utf8');
 const main=readFileSync(new URL('src/main.js',root),'utf8');
 const markup=readFileSync(new URL('src/ui/session-markup.js',root),'utf8');
 assert(css.includes('grid-template-areas:"dash blink" "interact attack"'));
 for(const action of ['dash','blink','attack','interact']){assert(css.includes('[data-ui='+action+']{grid-area:'+action+'}'));}
 assert(!hud.includes('grid-column:1 / -1'));
 assert(main.indexOf('./styles/controls-layout.css')>main.indexOf('./styles/hud.css'));
 assert(markup.includes('ca-top-hud')&&markup.includes('ca-study-stack')&&markup.includes('ca-bottom-hud'));
});


test('one finish gesture uses the current eligible host revision and locks duplicate requests',()=>{
 let current={index:2,total:3,revision:9,item:fixture('multiple_choice'),answer:{kind:'single_choice',choiceId:'item-0'},editing:false,encounter:{mode:'completion',pass:1,eligible:true,canAdvance:false},remainingSeconds:20},sent=[];
 const ctx={getState:()=>current,requestFinish:r=>{sent.push(r);return true;}};
 const req=createSessionRequests(ctx,{onPending(){},onFailure(){assert.fail('unexpected failure');},onState(){}});
 const shown={...current,revision:8,remainingSeconds:21};req.receive(current);
 assert(requestArenaFinish(ctx,req,shown));assert.deepEqual(sent,[9]);assert(!requestArenaFinish(ctx,req,shown));
 current={...current,revision:10};req.receive(current);
 assert.equal(req.pending(),null);assert(!requestArenaFinish(ctx,req,{...shown,index:1}));
 assert(!requestArenaFinish(ctx,req,{...shown,answer:null}));current={...current,remainingSeconds:0};assert(!requestArenaFinish(ctx,req,shown));req.dispose();
});

test('open arena retains floor design and tower at every supported radius without pillar assets',async()=>{
 const {createTemple}=await import('../study-session-games/crystal-arena-3d-playcanvas/src/rendering/asset-scene.js');
 for(let n=2;n<=100;n++){
  const layout=createSessionLayout(createQuestionMode(fixture('multiple_choice',n))),commands=createTemple(layout);
  assert.equal(commands.length,46);assert.equal(commands.filter(c=>c.mesh==='floorFacet').length,16);assert.equal(commands.filter(c=>c.mesh==='floorSeal').length,24);
  assert(commands.some(c=>c.mesh==='tower'));assert(commands.some(c=>c.mesh==='startRing'));
  assert(commands.every(c=>Object.hasOwn(OBJECTS,c.mesh)&&!/^pillar/i.test(c.mesh)));
 }
 assert(!Object.hasOwn(PACKAGES,'pillar'));assert(!Object.keys(OBJECTS).some(n=>/^pillar/i.test(n)));
 const root=new URL('../study-session-games/crystal-arena-3d-playcanvas/assets/',import.meta.url);assert(!readdirSync(root).includes('object-pillar.bin'));
 for(const [key,pkg] of Object.entries(PACKAGES))for(const page of pkg.pages){
  const file=readFileSync(new URL('../study-session-games/crystal-arena-3d-playcanvas/'+page.path,import.meta.url));assert.equal(file.byteLength,page.bytes);
  let offset=0;for(const name of page.variants){const desc=OBJECTS[name];assert.equal(desc.package,key);assert.equal(desc.path,page.path);assert.equal(desc.offset,offset);offset+=desc.bytes;}assert.equal(offset,page.bytes);
 }
});
test('fixed graphics remain identical under sustained slow and fast samples and pauses',async()=>{
 const {createGraphicsQuality,FIXED_GRAPHICS}=await import('../study-session-games/crystal-arena-3d-playcanvas/src/rendering/graphics-quality.js');
 const q=createGraphicsQuality();assert(Object.isFrozen(FIXED_GRAPHICS));assert.deepEqual(q.config(),{name:'Medium',pixels:1200000,shadow:512,lod:30});
 assert.equal(q.set,undefined);
 let reads=0,fps=20;
 q.connect(()=>{reads++;return {fps,gpuElapsedMs:null,frameIntervalP95Ms:1000/fps,worstFrameIntervalMs:1000/fps+5};});
 assert.equal(q.view().stats,null);
 for(const rate of [20,100]){
   fps=rate;
   const before=reads;
   for(let i=0;i<600;i++){
     q.record({width:600,height:450,shadow:512},'webgpu',3,{backlogMs:2,discardedMs:0});
     assert.equal(q.config(),FIXED_GRAPHICS);
   }
   assert.equal(reads,before);
   const stats=q.view().stats;
   assert.equal(stats.fps,rate);
   assert.equal(stats.p95,1000/rate);
   assert.equal(stats.worst,1000/rate+5);
   assert.equal(stats.gpuMs,null);
   assert.equal(reads,before+1);
 }
 const ui=readFileSync(new URL('../study-session-games/crystal-arena-3d-playcanvas/src/ui/dialogs.js',import.meta.url),'utf8');assert(!ui.includes("choice('Graphics quality'"));assert(ui.includes('Refresh performance data'));
});
