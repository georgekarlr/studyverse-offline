// Compare matched measured workloads without a fabricated performance budget.
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const BASELINE='f191ec3285845a63fbce853ea60bbed8f5532835';
const VIEWPORTS=[[844,390],[390,844]];
const SURFACES={route:['dashboard','library'],game:['session-vanilla-source','adventure-vanilla-source']};
const nonnegative=n=>Number.isFinite(n)&&n>=0;
const positive=n=>Number.isFinite(n)&&n>0;
const key=r=>[r.surface,r.iteration,r.width,r.height].join(':');
const near=(a,b)=>Math.abs(a-b)<=1e-6;
const ROUTE_PHASES=['emulationWallMs','settleWallMs','firstFrameWaitMs','secondFrameWaitMs'];
const stats=a=>{const v=a.slice().sort((x,y)=>x-y);return {n:v.length,medianMs:v[Math.floor(v.length/2)],worstMs:v.at(-1),samplesMs:v};};

function validateReport(report,workload){
  const surfaces=SURFACES[workload],game=workload==='game';
  const phaseVersion=report.routePhaseVersion??0;
  assert(phaseVersion===0||(!game&&phaseVersion===1),'Unknown route phase version');
  const e=report.environment;
  assert(e&&typeof e.userAgent==='string'&&e.userAgent.trim()&&Number.isInteger(e.hardwareConcurrency)&&e.hardwareConcurrency>0&&(e.deviceMemory===null||positive(e.deviceMemory)),'Invalid browser/device environment');
  assert(nonnegative(report.offlineReadyMs),'Invalid offline-ready timing');
  if(game){
    assert(typeof report.itemDigest==='string'&&report.itemDigest.trim(),'Missing common study item digest');
    assert(Array.isArray(report.launches),'Missing launch records');
    assert.deepEqual(report.launches.map(l=>l.surface).sort(),surfaces.slice().sort(),'Incorrect launch surface matrix');
    assert(report.launches.every(l=>nonnegative(l.readyMs)),'Invalid launch timing');
  }
  assert(Array.isArray(report.rows),'Missing rotation records');
  const expected=surfaces.flatMap(surface=>Array.from({length:5},(_,i)=>VIEWPORTS.map(([width,height])=>key({surface,iteration:i+1,width,height}))).flat());
  assert.deepEqual(report.rows.map(key).sort(),expected.sort(),'Incorrect rotation matrix');
  for(const r of report.rows){
    assert(Number.isInteger(r.iteration)&&Number.isInteger(r.width)&&Number.isInteger(r.height),'Non-numeric rotation key');
    assert(nonnegative(r.browserMs)&&nonnegative(r.wallMs)&&positive(r.scrollWidth)&&nonnegative(r.overflowPx),'Invalid rotation timing or scroll geometry');
    assert(near(r.overflowPx,Math.max(0,r.scrollWidth-r.width)),'Inconsistent horizontal overflow');
    if(phaseVersion===1){
      assert(r.phases&&ROUTE_PHASES.every(k=>nonnegative(r.phases[k])),'Invalid route phase timing');
      assert(near(r.phases.emulationWallMs+r.phases.settleWallMs,r.wallMs),'Inconsistent route wall phase total');
      assert(r.phases.firstFrameWaitMs+r.phases.secondFrameWaitMs<=r.browserMs+1e-6,'Inconsistent route browser phase total');
    }
    if(game){
      const f=r.frame;
      assert(r.sameFrame===true&&r.opaque===true&&f&&Number.isFinite(f.x)&&Number.isFinite(f.y)&&positive(f.width)&&positive(f.height),'Invalid retained opaque frame');
      const area=Math.max(0,Math.min(r.width,f.x+f.width)-Math.max(0,f.x))*Math.max(0,Math.min(r.height,f.y+f.height)-Math.max(0,f.y));
      assert(Number.isFinite(r.viewportCoverage)&&Number.isFinite(r.visibleFrameFraction)&&near(r.viewportCoverage,area/(r.width*r.height))&&near(r.visibleFrameFraction,area/(f.width*f.height)),'Inconsistent frame coverage');
    }
  }
}

export function comparePerformance(before,after){
  assert.equal(before.revision,BASELINE);
  assert.match(after.revision,/^[0-9a-f]{40}$/);
  assert.notEqual(before.revision,after.revision);
  const workload=before.workload??'route';
  assert(workload==='route'||workload==='game','Unknown workload');
  assert.equal(workload,after.workload??'route','Workload changed');
  validateReport(before,workload);validateReport(after,workload);
  assert.equal(before.routePhaseVersion??0,after.routePhaseVersion??0,'Route phase version changed');
  assert.deepEqual(before.environment,after.environment,'Browser/device configuration changed');
  const game=workload==='game',surfaces=SURFACES[workload];
  if(game)assert.equal(before.itemDigest,after.itemDigest,'Common study item digest changed');
  const groups=surfaces.flatMap(surface=>VIEWPORTS.map(([width,height])=>{
    const select=report=>report.rows.filter(r=>r.surface===surface&&r.width===width&&r.height===height);
    const a=select(before),b=select(after);
    const phaseStats=before.routePhaseVersion===1?{routePhases:Object.fromEntries(ROUTE_PHASES.map(k=>[k,{before:stats(a.map(r=>r.phases[k])),after:stats(b.map(r=>r.phases[k]))}]))}:{};
    return {surface,width,height,...phaseStats,before:stats(a.map(r=>r.browserMs)),after:stats(b.map(r=>r.browserMs)),beforeWall:stats(a.map(r=>r.wallMs)),afterWall:stats(b.map(r=>r.wallMs)),beforeMaxOverflow:Math.max(...a.map(r=>r.overflowPx)),afterMaxOverflow:Math.max(...b.map(r=>r.overflowPx)),...(game?{beforeMinViewportCoverage:Math.min(...a.map(r=>r.viewportCoverage)),afterMinViewportCoverage:Math.min(...b.map(r=>r.viewportCoverage)),beforeMinVisibleFrameFraction:Math.min(...a.map(r=>r.visibleFrameFraction)),afterMinVisibleFrameFraction:Math.min(...b.map(r=>r.visibleFrameFraction))}:{})};
  }));
  const scope=game?'Same runner/browser and dependencies, fresh profiles, matched selected two-item Vanilla source Session/Adventure workload; library contents may differ':'Same runner/browser and dependencies, fresh profiles, matched offline route rotation workload';
  return {scope:scope+'; baseline first then candidate, not randomized, driver-inclusive timing, no physical GPU/FPS claim or hard timing gate',before:before.revision,after:after.revision,environment:before.environment,workload,...(before.routePhaseVersion===1?{routePhaseVersion:1}:{}),...(game?{launches:{before:before.launches,after:after.launches}}:{}),offlineReadyMs:{before:before.offlineReadyMs,after:after.offlineReadyMs},groups};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [beforePath,afterPath,out]=process.argv.slice(2);
  assert(beforePath&&afterPath&&out,'Expected before, after and output paths');
  const [before,after]=await Promise.all([beforePath,afterPath].map(async p=>JSON.parse(await readFile(p,'utf8'))));
  const result=comparePerformance(before,after);
  await writeFile(out,JSON.stringify(result,null,2)+'\n');
  console.log((result.workload==='game'?'P07A MATCHED GAME COMPARISON ':'P07A MATCHED COMPARISON ')+JSON.stringify(result));
}
