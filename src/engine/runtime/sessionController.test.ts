import test from 'node:test';
import assert from 'node:assert/strict';
import {CANONICAL_SEED_FIXTURE} from '../../data/seedStudySet';
import type {CanonicalStudyItem,LearnerAnswer,StudyQueueItem} from '../../types/study';
import {createSessionController,SESSION_PROTOCOL_VERSION} from './sessionController';
const fixture=CANONICAL_SEED_FIXTURE.items;
const mc=fixture.find(i=>i.item_type==='multiple_choice')!;
const queueFor=(items:CanonicalStudyItem[]):StudyQueueItem[]=>items.map((data,i)=>({
  queueKey:'private-queue-'+i,studySetId:'private-set',studySetTitle:'Private title',included:true,moduleId:'standard',
  item:{id:'private-item-'+i,study_set_id:'private-set',position:i,item_type:data.item_type,data,created_at:'',updated_at:''},
}));
const frame={};
function make(queue=queueFor([mc]),checkMode:'review_at_end'|'after_answering'='review_at_end',extra:Partial<Parameters<typeof createSessionController>[0]>={}){
  return createSessionController({queue,supportedTypes:fixture.map(i=>i.item_type),moduleName:'Session fixture',token:'test-token',checkMode,now:()=>0,...extra});
}
function send(c:ReturnType<typeof make>,type:string,extra:Record<string,unknown>={},source:unknown=frame){
  return c.handleMessage({source,expectedSource:frame,data:{version:SESSION_PROTOCOL_VERSION,type,token:'test-token',revision:c.getState().revision,...extra}});
}
function answerFor(item:CanonicalStudyItem):LearnerAnswer{
  switch(item.item_type){
    case 'flashcard':return {kind:'flashcard',reviewed:true};
    case 'multiple_choice':return {kind:'single_choice',choiceId:item.content.options[0].id};
    case 'multiple_select':return {kind:'multiple_select',choiceIds:[item.content.options[0].id]};
    case 'short_answer':return {kind:'exact_text',answers:['sample']};
    case 'fill_blank':return {kind:'exact_text',answers:item.content.blanks.map(()=> 'sample')};
    case 'matching':return {kind:'matching_pairs',pairs:item.content.left.map((l,i)=>({left:l.id,right:item.content.right[i].id}))};
    case 'ordering':return {kind:'sequence_order',order:item.content.choices.map(c=>c.id)};
  }
}
test('session controller snapshots included queue and projects only the current learner-visible item',()=>{
  const queue=queueFor([mc,fixture[0],fixture[1]]);queue[1].included=false;
  const c=make(queue);queue[0].item.data=fixture[0];
  const state=c.getState();
  assert.equal(state.total,2);assert.equal(state.item.item_type,'multiple_choice');
  assert.doesNotMatch(JSON.stringify(state),/answer_key|private-queue|private-set|private-item|Private title/);
  assert.throws(()=>make(queueFor([mc]),'review_at_end',{supportedTypes:['flashcard']}),/support every/);
  assert.throws(()=>make([]),/nonempty/);
  const duplicate=queueFor([mc,mc]);duplicate[1].queueKey=duplicate[0].queueKey;
  assert.throws(()=>make(duplicate),/unique/);
});
test('review-at-end responses are identical despite different private answer keys; host completion grades differently',()=>{
  if(mc.item_type!=='multiple_choice')throw Error('Missing sample');
  const a=structuredClone(mc),b=structuredClone(mc);
  const chosen=mc.content.options[0].id;
  a.answer_key.evaluator.correct_choice_id=chosen;
  b.answer_key.evaluator.correct_choice_id=mc.content.options[1].id;
  const ca=make(queueFor([a,mc])),cb=make(queueFor([b,mc]));
  const answer={kind:'single_choice',choiceId:chosen};
  assert.deepEqual(send(ca,'STUDYVERSE_SESSION_SUBMIT',{answer}),send(cb,'STUDYVERSE_SESSION_SUBMIT',{answer}));
  assert.deepEqual(send(ca,'STUDYVERSE_SESSION_NEXT'),send(cb,'STUDYVERSE_SESSION_NEXT'));
  assert.equal(ca.getState().feedback,null);assert.equal(cb.getState().feedback,null);
  assert.equal(ca.finish('completed')?.attempts[0].result.score,1);
  assert.equal(cb.finish('completed')?.attempts[0].result.score,0);
});
test('session gate rejects wrong source, token, version, forged score, stale revision and duplicate proposals',()=>{
  const c=make(queueFor([mc,mc])),answer=answerFor(mc);
  assert.deepEqual(send(c,'STUDYVERSE_SESSION_SUBMIT',{answer},{}),{accepted:false,reason:'invalid_source'});
  assert.deepEqual(send(c,'STUDYVERSE_SESSION_SUBMIT',{answer,token:'wrong'}),{accepted:false,reason:'invalid_token'});
  assert.deepEqual(send(c,'STUDYVERSE_SESSION_SUBMIT',{answer,version:2}),{accepted:false,reason:'invalid_envelope'});
  assert.deepEqual(send(c,'STUDYVERSE_SESSION_SUBMIT',{answer,score:1}),{accepted:false,reason:'invalid_envelope'});
  assert.deepEqual(send(c,'STUDYVERSE_SESSION_SUBMIT',{answer:{kind:'single_choice',choiceId:'missing'}}),{accepted:false,reason:'invalid_answer'});
  assert.equal(send(c,'STUDYVERSE_SESSION_SUBMIT',{answer}).accepted,true);
  assert.deepEqual(send(c,'STUDYVERSE_SESSION_SUBMIT',{answer}),{accepted:false,reason:'already_answered'});
  assert.equal(send(c,'STUDYVERSE_SESSION_NEXT').accepted,true);
  assert.deepEqual(send(c,'STUDYVERSE_SESSION_SUBMIT',{answer,revision:0}),{accepted:false,reason:'stale_revision'});
  assert.deepEqual(send(c,'STUDYVERSE_SESSION_NEXT'),{accepted:false,reason:'out_of_bounds'});
  assert.equal(send(c,'STUDYVERSE_SESSION_PREVIOUS').accepted,true);
  assert.deepEqual(c.getState().answer,answer);
  c.dispose();assert.deepEqual(send(c,'STUDYVERSE_SESSION_NEXT'),{accepted:false,reason:'inactive'});
});
test('all seven active types share a controller with immediate host feedback and one completion',()=>{
  const items=[...new Map(fixture.map(i=>[i.item_type,i])).values()];
  assert.equal(items.length,7);
  const c=make(queueFor(items),'after_answering');
  items.forEach((item,i)=>{
    assert.equal(c.getState().index,i);
    assert.equal(send(c,'STUDYVERSE_SESSION_SUBMIT',{answer:answerFor(item)}).accepted,true);
    assert.ok(c.getState().feedback);
    if(i<items.length-1)assert.equal(send(c,'STUDYVERSE_SESSION_NEXT').accepted,true);
  });
  const done=c.finish('completed');
  assert.equal(done?.attempts.length,7);assert.equal(done?.recordable.length,7);
  assert.ok(done?.attempts.every(a=>a.usedModuleName==='Session fixture'));
  assert.equal(c.finish('completed'),null);
});
test('guest completion is a request; host timer expires once and respects unanswered recording policy',()=>{
  let clock=0;
  const c=make(queueFor([mc,mc]),'review_at_end',{timerSeconds:2,now:()=>clock});
  assert.equal(c.finish('timeout'),null);
  assert.equal(send(c,'STUDYVERSE_SESSION_REQUEST_FINISH').accepted,true);
  assert.equal(send(c,'STUDYVERSE_SESSION_SUBMIT',{answer:answerFor(mc)}).accepted,true);
  clock=1501;assert.equal(c.getState().remainingSeconds,1);
  clock=0;assert.equal(c.getState().remainingSeconds,1);
  clock=2001;assert.deepEqual(send(c,'STUDYVERSE_SESSION_NEXT'),{accepted:false,reason:'inactive'});
  const done=c.expireIfDue();
  assert.equal(done?.reason,'timeout');assert.equal(done?.recordable.length,2);assert.equal(done?.attempts[1].result.score,0);
  assert.equal(c.expireIfDue(),null);
  const immediate=make(queueFor([mc,mc]),'after_answering');
  assert.equal(send(immediate,'STUDYVERSE_SESSION_SUBMIT',{answer:answerFor(mc)}).accepted,true);
  assert.equal(immediate.finish('completed')?.recordable.length,1);
});

test('trusted edit/retry rotates revision and preserves last accepted answer until a valid replacement',()=>{
  for(const mode of ['review_at_end','after_answering'] as const){
    const c=make(queueFor([mc]),mode);
    if(mc.item_type!=='multiple_choice')throw Error('Missing fixture');
    const first={kind:'single_choice',choiceId:mc.content.options[0].id};
    const second={kind:'single_choice',choiceId:mc.content.options[1].id};
    assert.equal(send(c,'STUDYVERSE_SESSION_SUBMIT',{answer:first}).accepted,true);
    const oldRevision=c.getState().revision;
    assert.equal(c.reopenAnswer(),true);
    assert.equal(c.getState().editing,true);
    assert.equal(c.getState().feedback,null);
    assert.deepEqual(c.getState().answer,first);
    assert.equal(c.getState().answeredCount,1);
    assert.deepEqual(send(c,'STUDYVERSE_SESSION_SUBMIT',{answer:second,revision:oldRevision}),{accepted:false,reason:'stale_revision'});
    assert.equal(send(c,'STUDYVERSE_SESSION_SUBMIT',{answer:second}).accepted,true);
    assert.equal(c.getState().editing,false);
    assert.deepEqual(c.finish('completed')?.attempts[0].answer,second);
    const unfinished=make(queueFor([mc]),mode);
    send(unfinished,'STUDYVERSE_SESSION_SUBMIT',{answer:first});unfinished.reopenAnswer();
    assert.deepEqual(unfinished.finish('completed')?.attempts[0].answer,first);
  }
});

test('results-only session feedback redacts answer-bearing text from guest state while retaining the full trusted evaluation',()=>{
  if(mc.item_type!=='multiple_choice')throw Error('Missing fixture');
  const wrong=mc.content.options.find(o=>o.id!==mc.answer_key.evaluator.correct_choice_id)!;
  const c=make(queueFor([mc]),'after_answering',{showCorrectAnswer:false});
  assert.equal(send(c,'STUDYVERSE_SESSION_SUBMIT',{answer:{kind:'single_choice',choiceId:wrong.id}}).accepted,true);
  const feedback=c.getState().feedback!;
  assert.equal(feedback.feedback,'Incorrect.');
  assert.equal(feedback.correctAnswerDisplay,'');
  assert.equal(feedback.explanation,undefined);
  assert.equal(feedback.score,0);
  const finished=c.finish('completed')!;
  assert.equal(finished.attempts[0].result.score,0);
  assert.ok(finished.attempts[0].result.correctAnswerDisplay);
  const deferred=make(queueFor([mc]),'review_at_end',{showCorrectAnswer:true});
  send(deferred,'STUDYVERSE_SESSION_SUBMIT',{answer:{kind:'single_choice',choiceId:wrong.id}});
  assert.equal(deferred.getState().feedback,null);
});

test('continuous mastery retains original IDs, repeats delayed misses and gates victory',()=>{
  if(mc.item_type!=='multiple_choice')throw Error('Missing fixture');
  const wrong={kind:'single_choice',choiceId:mc.content.options.find(o=>o.id!==mc.answer_key.evaluator.correct_choice_id)!.id};
  const right={kind:'single_choice',choiceId:mc.answer_key.evaluator.correct_choice_id};
  const c=make(queueFor([mc,mc]),'after_answering',{encounterMode:'mastery',showCorrectAnswer:false});
  const submit=(answer:typeof wrong)=>send(c,'STUDYVERSE_SESSION_SUBMIT',{answer});
  assert.equal(c.getState().encounter?.eligible,false);
  assert.equal(send(c,'STUDYVERSE_SESSION_REQUEST_FINISH').accepted,false);
  assert.equal(c.navigate(1),false);
  assert.equal(submit(wrong).accepted,true);
  assert.equal(c.getState().feedback?.correctAnswerDisplay,'');
  assert.equal(c.getState().encounter?.canAdvance,true);
  assert.equal(submit(wrong).accepted,false);
  assert.equal(send(c,'STUDYVERSE_SESSION_NEXT').accepted,true);
  assert.equal(submit(right).accepted,true);
  assert.equal(c.getState().answeredCount,2);
  assert.equal(c.getState().encounter?.eligible,false);
  assert.equal(send(c,'STUDYVERSE_SESSION_NEXT').accepted,true);
  assert.equal(c.getState().index,0);
  assert.equal(c.getState().encounter?.pass,2);
  assert.equal(c.getState().answer,null);
  assert.equal(c.getState().feedback,null);
  assert.equal(c.setPaused(true),true);
  assert.equal(submit(right).accepted,false);
  assert.equal(c.setPaused(false),true);
  assert.equal(submit(right).accepted,true);
  assert.equal(c.getState().encounter?.eligible,true);
  assert.equal(c.getState().encounter?.perfect,false);
  assert.equal(send(c,'STUDYVERSE_SESSION_REQUEST_FINISH').accepted,true);
  const done=c.finish('completed')!;
  assert.equal(done.recordable.length,2);
  assert.equal(done.encounter?.attemptCount,3);
  assert.equal(done.encounter?.eligible,true);
  assert.ok(done.attempts.every(a=>a.result.isCorrect));
});

test('continuous completion allows wrong answers and optional single repeat pass, perfect requires first-pass full credit',()=>{
  if(mc.item_type!=='multiple_choice')throw Error('Missing fixture');
  const wrong={kind:'single_choice',choiceId:mc.content.options.find(o=>o.id!==mc.answer_key.evaluator.correct_choice_id)!.id};
  const right={kind:'single_choice',choiceId:mc.answer_key.evaluator.correct_choice_id};
  const basic=make(queueFor([mc]),'after_answering',{encounterMode:'completion'});
  send(basic,'STUDYVERSE_SESSION_SUBMIT',{answer:wrong});
  assert.equal(basic.getState().encounter?.eligible,true);
  assert.equal(basic.getState().encounter?.perfect,false);
  const retry=make(queueFor([mc]),'after_answering',{encounterMode:'completion',repeatIncorrect:true});
  send(retry,'STUDYVERSE_SESSION_SUBMIT',{answer:wrong});
  assert.equal(retry.getState().encounter?.eligible,false);
  send(retry,'STUDYVERSE_SESSION_NEXT');
  send(retry,'STUDYVERSE_SESSION_SUBMIT',{answer:wrong});
  assert.equal(retry.getState().encounter?.eligible,true);
  assert.equal(retry.getState().encounter?.canAdvance,false);
  const perfect=make(queueFor([mc]),'after_answering',{encounterMode:'mastery'});
  send(perfect,'STUDYVERSE_SESSION_SUBMIT',{answer:right});
  assert.equal(perfect.getState().encounter?.perfect,true);
  assert.throws(()=>make(queueFor([mc]),'review_at_end',{encounterMode:'mastery'}),/immediate/);
  assert.equal(make().getState().encounter,undefined);
});

import {formatSessionRejectionDiagnostic} from './preparedSessionSandbox';

test('all seven active item types complete continuous Completion & Mastery submit/feedback/next lifecycle cleanly',()=>{
  const items=[...new Map(fixture.map(i=>[i.item_type,i])).values()];
  for(const mode of ['completion','mastery'] as const){
    const c=make(queueFor(items),'after_answering',{encounterMode:mode});
    assert.equal(c.getState().encounter?.mode,mode);
    items.forEach((item,i)=>{
      assert.equal(c.getState().index,i);
      const res=send(c,'STUDYVERSE_SESSION_SUBMIT',{answer:answerFor(item)});
      assert.equal(res.accepted,true);
      assert.ok(c.getState().feedback,'immediate feedback available for '+item.item_type);
      assert.equal(c.getState().encounter?.canAdvance,i<items.length-1||mode==='mastery');
      if(i<items.length-1){
        assert.equal(send(c,'STUDYVERSE_SESSION_NEXT').accepted,true);
      }
    });
    if(mode==='completion'){
      assert.equal(c.getState().encounter?.eligible,true);
    }
  }
});

test('host rejection diagnostic formatter returns bounded secret-free warnings',()=>{
  for(const reason of ['stale_revision','invalid_answer','already_answered','out_of_bounds','inactive','invalid_envelope','unknown_type','unexpected']){
    const msg=formatSessionRejectionDiagnostic(reason);
    assert.ok(msg.length>0&&msg.length<=160);
    assert.doesNotMatch(msg,/test-token|answer_key|private-set|private-item/);
  }
});
