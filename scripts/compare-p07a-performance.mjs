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
const expected=['dashboard','library'].flatMap(s=>Array.from({length:5},(_,i)=>[[844,390],[390,844]].map(([w,h])=>[s,i+1,w,h].join(':'))).flat());
for(const report of [before,after]){
  assert.deepEqual(report.rows.map(key).sort(),expected.slice().sort());
  assert(report.rows.every(r=>Number.isFinite(r.browserMs)&&r.browserMs>=0&&Number.isFinite(r.wallMs)&&r.wallMs>=0&&Number.isFinite(r.overflowPx)&&r.overflowPx>=0));
}
const stats=a=>{const v=a.slice().sort((x,y)=>x-y);return {n:v.length,medianMs:v[Math.floor(v.length/2)],worstMs:v.at(-1),samplesMs:v};};
const groups=['dashboard','library'].flatMap(surface=>[[844,390],[390,844]].map(([width,height])=>{
  const select=report=>report.rows.filter(r=>r.surface===surface&&r.width===width&&r.height===height);
  const a=select(before),b=select(after);
  return {surface,width,height,before:stats(a.map(r=>r.browserMs)),after:stats(b.map(r=>r.browserMs)),beforeWall:stats(a.map(r=>r.wallMs)),afterWall:stats(b.map(r=>r.wallMs)),beforeMaxOverflow:Math.max(...a.map(r=>r.overflowPx)),afterMaxOverflow:Math.max(...b.map(r=>r.overflowPx))};
}));
const result={scope:'Same runner and browser, fresh profiles, same dependencies, identical route rotation workload; baseline first then candidate, not randomized, no physical GPU/FPS claim or hard timing gate',before:before.revision,after:after.revision,environment:before.environment,offlineReadyMs:{before:before.offlineReadyMs,after:after.offlineReadyMs},groups};
await writeFile(out,JSON.stringify(result,null,2)+'\n');
console.log('P07A MATCHED COMPARISON '+JSON.stringify(result));
