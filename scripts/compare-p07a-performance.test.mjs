import assert from 'node:assert/strict';
import test from 'node:test';
import {comparePerformance} from './compare-p07a-performance.mjs';

function pair(game=false){
  const surfaces=game?['session-vanilla-source','adventure-vanilla-source']:['dashboard','library'];
  const rows=surfaces.flatMap(surface=>Array.from({length:5},(_,i)=>[[844,390],[390,844]].map(([width,height])=>({surface,iteration:i+1,width,height,browserMs:i+1,wallMs:i+2,scrollWidth:width,overflowPx:0,...(game?{sameFrame:true,opaque:true,frame:{x:0,y:height/2,width,height},viewportCoverage:0.5,visibleFrameFraction:0.5}:{})}))).flat());
  const before={revision:'f191ec3285845a63fbce853ea60bbed8f5532835',environment:{userAgent:'Synthetic Chrome',hardwareConcurrency:2,deviceMemory:null},offlineReadyMs:100,rows,...(game?{workload:'game',itemDigest:'same-items',launches:surfaces.map(surface=>({surface,readyMs:20}))}:{})};
  const after=structuredClone(before);after.revision='a'.repeat(40);
  after.rows.forEach(r=>{r.browserMs+=1;r.wallMs+=2;});
  return [before,after];
}

test('valid route and game pairs retain four groups, medians and worst observations',()=>{
  for(const game of [false,true]){
    const [a,b]=pair(game);const result=comparePerformance(a,b);
    assert.equal(result.workload,game?'game':'route');assert.equal(result.groups.length,4);
    for(const g of result.groups){assert.deepEqual(g.before,{n:5,medianMs:3,worstMs:5,samplesMs:[1,2,3,4,5]});assert.equal(g.after.medianMs,4);assert.equal(g.afterWall.worstMs,8);if(game)assert.equal(g.afterMinVisibleFrameFraction,0.5);}
    assert.equal(result.scope.includes('library contents may differ'),game);
  }
});

const invalid=[
  ['unknown workload',false,([a,b])=>{a.workload=b.workload='unknown';},/Unknown workload/],
  ['mismatched workload',false,([,b])=>{b.workload='game';},/Workload changed/],
  ['duplicate rotation',false,([,b])=>{b.rows[1]=b.rows[0];},/Incorrect rotation matrix/],
  ['string rotation key',false,([,b])=>{b.rows[0].iteration='1';},/Non-numeric rotation key/],
  ['invalid timing',false,([,b])=>{b.rows[0].browserMs=-1;},/Invalid rotation timing/],
  ['inconsistent overflow',false,([,b])=>{b.rows[0].overflowPx=1;},/Inconsistent horizontal overflow/],
  ['invalid offline ready',false,([,b])=>{b.offlineReadyMs=null;},/Invalid offline-ready timing/],
  ['missing environment',false,([a,b])=>{delete a.environment;delete b.environment;},/Invalid browser\/device environment/],
  ['changed environment',false,([,b])=>{b.environment.hardwareConcurrency=4;},/Browser\/device configuration changed/],
  ['duplicate launch',true,([,b])=>{b.launches[1]=b.launches[0];},/Incorrect launch surface matrix/],
  ['invalid launch timing',true,([,b])=>{b.launches[0].readyMs=-1;},/Invalid launch timing/],
  ['changed item digest',true,([,b])=>{b.itemDigest='different';},/Common study item digest changed/],
  ['nonboolean frame continuity',true,([,b])=>{b.rows[0].sameFrame='true';},/Invalid retained opaque frame/],
  ['invalid frame coordinate',true,([,b])=>{b.rows[0].frame.x=null;},/Invalid retained opaque frame/],
  ['false coverage',true,([,b])=>{b.rows[0].viewportCoverage=0.7;},/Inconsistent frame coverage/],
];
for(const [name,game,mutate,pattern] of invalid)test('rejects '+name,()=>{const p=pair(game);mutate(p);assert.throws(()=>comparePerformance(...p),pattern);});

test('real overflow and partially or fully clipped frames remain measured outcomes, not failures',()=>{
  const [a,b]=pair(true);const row=a.rows[0];row.scrollWidth=row.width+20;row.overflowPx=20;row.frame.y=row.height;row.viewportCoverage=row.visibleFrameFraction=0;
  const g=comparePerformance(a,b).groups[0];assert.equal(g.beforeMaxOverflow,20);assert.equal(g.beforeMinVisibleFrameFraction,0);
});

function phasePair(){
  const p=pair();
  for(const report of p){report.routePhaseVersion=1;for(const row of report.rows)row.phases={emulationWallMs:1,settleWallMs:row.wallMs-1,firstFrameWaitMs:0.25,secondFrameWaitMs:0.25};}
  return p;
}
test('route phase diagnostics preserve original aggregates and report each component',()=>{
  const p=phasePair(),result=comparePerformance(...p);
  assert.equal(result.routePhaseVersion,1);assert.equal(result.groups[0].before.medianMs,3);
  assert.equal(result.groups[0].routePhases.emulationWallMs.before.medianMs,1);
  assert.equal(result.groups[0].routePhases.settleWallMs.after.medianMs,5);
});
test('route phase evidence must exist on both reports',()=>{
  const p=phasePair();delete p[1].routePhaseVersion;
  assert.throws(()=>comparePerformance(...p),/Route phase version changed/);
});
test('reject invalid or inconsistent route phase evidence',()=>{
  for(const [mutate,pattern] of [
    [r=>delete r.phases,/Invalid route phase timing/],
    [r=>{r.phases.firstFrameWaitMs=-1;},/Invalid route phase timing/],
    [r=>{r.phases.emulationWallMs+=1;},/Inconsistent route wall phase total/],
    [r=>{r.phases.secondFrameWaitMs=r.browserMs+1;},/Inconsistent route browser phase total/],
  ]){const p=phasePair();mutate(p[1].rows[0]);assert.throws(()=>comparePerformance(...p),pattern);}
});
test('reject route diagnostics on game workload and unknown versions',()=>{
  const p=pair(true);p[0].routePhaseVersion=1;assert.throws(()=>comparePerformance(...p),/Unknown route phase version/);
  const q=phasePair();q[0].routePhaseVersion=2;assert.throws(()=>comparePerformance(...q),/Unknown route phase version/);
});
