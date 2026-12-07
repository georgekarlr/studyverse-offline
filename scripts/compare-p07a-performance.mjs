// Compare identical measured workloads, without a fabricated performance budget.
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const [beforePath,afterPath,out]=process.argv.slice(2);
assert(beforePath&&afterPath&&out,'Expected before, after and output paths');
const [before,after]=await Promise.all([beforePath,afterPath].map(async p=>JSON.parse(await readFile(p,'utf8'))));
assert.equal(before.revision,'f191ec3285845a63fbce853ea60bbed8f5532835');
assert.match(after.revision,/^[0-9a-f]{40}$/);
assert.notEqual(before.revision,after.revision);
assert.deepEqual(before.environment,after.environment,'Browser/device configuration changed');
const key=r=>[r.surface,r.iteration,r.width,r.height].join(':');
assert.equal(before.workload??'route',after.workload??'route');
const game=before.workload==='game',surfaces=game?['session-vanilla-source','adventure-vanilla-source']:['dashboard','library'];
if(game){
  assert(before.itemDigest&&before.itemDigest===after.itemDigest,'Common study item digest changed');
  for(const report of [before,after])assert(report.launches.length===2&&report.launches.every(l=>surfaces.includes(l.surface)&&Number.isFinite(l.readyMs)&&l.readyMs>=0));
}
const expected=surfaces.flatMap(s=>Array.from({length:5},(_,i)=>[[844,390],[390,844]].map(([w,h])=>[s,i+1,w,h].join(':'))).flat());
for(const report of [before,after]){
  assert.deepEqual(report.rows.map(key).sort(),expected.slice().sort());
  assert(report.rows.every(r=>Number.isFinite(r.browserMs)&&r.browserMs>=0&&Number.isFinite(r.wallMs)&&r.wallMs>=0&&Number.isFinite(r.overflowPx)&&r.overflowPx>=0));
  if(game)assert(report.rows.every(r=>r.sameFrame&&r.opaque&&r.frame.width>0&&r.frame.height>0&&Number.isFinite(r.viewportCoverage)&&r.viewportCoverage>=0&&r.viewportCoverage<=1.001&&Number.isFinite(r.visibleFrameFraction)&&r.visibleFrameFraction>=0&&r.visibleFrameFraction<=1.001));
}
const stats=a=>{const v=a.slice().sort((x,y)=>x-y);return {n:v.length,medianMs:v[Math.floor(v.length/2)],worstMs:v.at(-1),samplesMs:v};};
const groups=surfaces.flatMap(surface=>[[844,390],[390,844]].map(([width,height])=>{
  const select=report=>report.rows.filter(r=>r.surface===surface&&r.width===width&&r.height===height);
  const a=select(before),b=select(after);
  return {surface,width,height,before:stats(a.map(r=>r.browserMs)),after:stats(b.map(r=>r.browserMs)),beforeWall:stats(a.map(r=>r.wallMs)),afterWall:stats(b.map(r=>r.wallMs)),beforeMaxOverflow:Math.max(...a.map(r=>r.overflowPx)),afterMaxOverflow:Math.max(...b.map(r=>r.overflowPx)),...(game?{beforeMinViewportCoverage:Math.min(...a.map(r=>r.viewportCoverage)),afterMinViewportCoverage:Math.min(...b.map(r=>r.viewportCoverage)),beforeMinVisibleFrameFraction:Math.min(...a.map(r=>r.visibleFrameFraction)),afterMinVisibleFrameFraction:Math.min(...b.map(r=>r.visibleFrameFraction))}:{})};
}));
const result={scope:'Same runner and browser, fresh profiles, same dependencies, identical route rotation workload; baseline first then candidate, not randomized, no physical GPU/FPS claim or hard timing gate',before:before.revision,after:after.revision,environment:before.environment,workload:game?'game':'route',...(game?{launches:{before:before.launches,after:after.launches}}:{}),offlineReadyMs:{before:before.offlineReadyMs,after:after.offlineReadyMs},groups};
await writeFile(out,JSON.stringify(result,null,2)+'\n');
console.log((game?'P07A MATCHED GAME COMPARISON ':'P07A MATCHED COMPARISON ')+JSON.stringify(result));
