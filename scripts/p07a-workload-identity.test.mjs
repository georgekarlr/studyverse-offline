import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {projectWorkloadItems} from '../tests/browser/p07aWorkloadIdentity.mjs';
import {instrumentFixture} from './prepare-p07a-performance-baseline.mjs';
const items=[{id:'one',study_set_id:'set',position:0,item_type:'flashcard',data:{item_type:'flashcard',content:{front:'Q',back:'A'},answer_key:{grading_policy:'completion'}},created_at:'first',updated_at:'first'},{id:'two',study_set_id:'set',position:1,item_type:'multiple_choice',data:{item_type:'multiple_choice',content:{question:'Q',options:[{id:'a',text:'A'},{id:'b',text:'B'}]},answer_key:{evaluator:{correct_choice_id:'a'}}},created_at:'first',updated_at:'first'}];
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const workload=rows=>digest(projectWorkloadItems(rows));
test('fresh profile IDs and timestamps differ but workload digest matches',()=>{
  const other=items.map(r=>({...r,id:'new-'+r.id,created_at:'later',updated_at:'later'}));
  assert.notEqual(digest(items),digest(other));assert.equal(workload(items),workload(other));
});
test('content, grading and option order remain part of workload identity',()=>{
  for(const edit of [r=>{r[0].data.content.back='changed';},r=>{r[1].data.answer_key.evaluator.correct_choice_id='b';},r=>{r[1].data.content.options.reverse();}]){const other=structuredClone(items);edit(other);assert.notEqual(workload(items),workload(other));}
});
test('item order is significant and invalid positions or types are rejected',()=>{
  assert.notEqual(workload(items),workload([...items].reverse().map((r,position)=>({...r,position}))));
  assert.throws(()=>workload([...items].reverse()),/order or type/);assert.throws(()=>workload([]),/Missing workload/);assert.throws(()=>workload([{...items[0],item_type:'multiple_choice'}]),/order or type/);
});
test('baseline instrumentation retains full digest and fails closed on missing or duplicate anchors',()=>{
  const src="import {CANONICAL_SEED_FIXTURE} from '../../src/data/seedStudySet';\nfunction snapshot(){return {publicEnabled,adventureEnabled,itemDigest:set?await digest(set.items):null,};}";
  const out=instrumentFixture(src);assert(out.includes('itemDigest:set?await digest(set.items):null,'));assert(out.includes('workloadItemDigest:set?await digest(projectWorkloadItems(set.items)):null,'));assert(out.includes("independentEnabled:isIntegrationTypeEnabled('independent'),"));assert(out.includes("import {projectWorkloadItems} from './p07aWorkloadIdentity.mjs';"));assert.throws(()=>instrumentFixture('wrong'),/Unexpected fixture anchor/);assert.throws(()=>instrumentFixture(src+src),/Unexpected fixture anchor/);
});
