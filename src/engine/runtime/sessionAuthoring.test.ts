import test from 'node:test';
import assert from 'node:assert/strict';
import {ACTIVE_STUDY_ITEM_TYPES} from '../../types/study';
import {createSessionSampleQueue,createSessionStarter,validateSessionSupportedTypes} from './sessionAuthoring';
import {buildSessionSandboxDocument} from './sessionSandboxDocument';
test('session authoring supports unique active types and deterministic disposable queues',()=>{
  assert.throws(()=>validateSessionSupportedTypes([]),/distinct/);
  assert.throws(()=>validateSessionSupportedTypes(['flashcard','flashcard']),/distinct/);
  assert.throws(()=>validateSessionSupportedTypes(['retired']),/distinct/);
  const all=createSessionSampleQueue(ACTIVE_STUDY_ITEM_TYPES);
  assert.equal(all.length,7);
  assert.equal(new Set(all.map(i=>i.queueKey)).size,7);
  assert.equal(createSessionSampleQueue(['multiple_choice']).length,2);
});
test('generated multi-file session starter compiles for every active type and mixed session',()=>{
  for(const types of [...ACTIVE_STUDY_ITEM_TYPES.map(t=>[t]),[...ACTIVE_STUDY_ITEM_TYPES]]){
    const starter=createSessionStarter(types);
    const html=buildSessionSandboxDocument({framework:'vanilla',sourceCode:'',...starter},'test');
    assert.match(html,/renderSession/);assert.match(html,/mountAnswer/);
    assert.doesNotMatch(html,/answer_key/);
  }
});


test('React session starter compiles every active item type without embedding grading keys',()=>{
  for(const types of [...ACTIVE_STUDY_ITEM_TYPES.map(t=>[t]),[...ACTIVE_STUDY_ITEM_TYPES]]){
    const starter=createSessionStarter(types,'react');
    const html=buildSessionSandboxDocument({framework:'react',sourceCode:'',...starter},'t');
    assert.match(html,/entry\.SessionGame/);assert.doesNotMatch(html,/answer_key/);
  }
});


test('Canvas session starter compiles all active types with persistent frame callback and public controls',()=>{
  for(const types of [...ACTIVE_STUDY_ITEM_TYPES.map(t=>[t]),[...ACTIVE_STUDY_ITEM_TYPES]]){
    const starter=createSessionStarter(types,'canvas2d');
    const html=buildSessionSandboxDocument({framework:'canvas2d',sourceCode:'',...starter},'t');
    assert.match(starter.files[0].content,/ctx.onFrame/);assert.match(starter.files[0].content,/stopDrawing\(\)/);assert.match(html,/createSessionCanvas/);assert.doesNotMatch(html,/answer_key/);
  }
});


test('Web Components session starter compiles all active types and shared public response controls',()=>{
  for(const types of [...ACTIVE_STUDY_ITEM_TYPES.map(t=>[t]),[...ACTIVE_STUDY_ITEM_TYPES]]){
    const starter=createSessionStarter(types,'web_components');
    const html=buildSessionSandboxDocument({framework:'web_components',sourceCode:'',...starter},'t');
    assert.match(starter.files[0].content,/StudySessionElement extends HTMLElement/);assert.match(starter.files[0].content,/disconnectedCallback/);assert.match(html,/mountSessionElement/);assert.doesNotMatch(html,/answer_key/);
  }
});

test('all generated starters offer revision-bound continuous continuation without changing grading',()=>{
 for(const framework of ['vanilla','react','canvas2d','web_components'] as const){
  const starter=createSessionStarter(['flashcard','multiple_choice'],framework);
  const source=starter.files.map(f=>f.content).join('\n');
  assert.match(source,/mountContinuation/);assert.match(source,/state\.encounter\.canAdvance/);assert.match(source,/state\.encounter\.eligible/);assert.match(source,/action\(state\.revision\)/);
 }
});
