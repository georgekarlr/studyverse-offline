import test from 'node:test';
import assert from 'node:assert/strict';
import {ACTIVE_STUDY_ITEM_TYPES} from '../../types/study';
import {createSessionSampleQueue,createSessionStarter,validateSessionSupportedTypes} from './sessionAuthoring';
import {buildSessionSandboxDocument} from './sessionSandboxDocument';
import {createBossArena3dStarter} from './bossArena3dStarter';
import {assertSessionSourceFiles} from './sessionSourceValidation';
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


test('Boss Arena starter is a fresh editable session project with all active item types and a self-contained sandbox',()=>{
  const draft=createBossArena3dStarter();
  assert.equal(draft.integrationType,'study_session');
  assert.equal(draft.framework,'vanilla');
  assert.equal(draft.projectId,undefined);
  assert.equal(draft.installed,false);
  assert.deepEqual(draft.supportedTypes,[...ACTIVE_STUDY_ITEM_TYPES]);
  assert.equal(draft.files.length,7);
  const sourceCode=draft.files.find(f=>f.path===draft.entryFile)!.content;
  assertSessionSourceFiles(draft.framework,draft.files,draft.entryFile,sourceCode);
  const html=buildSessionSandboxDocument({framework:draft.framework,sourceCode,entryFile:draft.entryFile,files:draft.files},'boss-arena-test');
  assert.match(html,/createEncounter/);
  assert.match(html,/webgl2/i);
  assert.match(html,/ba-root/);
  assert.doesNotMatch(html,/answer_key/);
  draft.files[0].content='changed';draft.supportedTypes.pop();
  const another=createBossArena3dStarter();
  assert.equal(another.files[0].content,sourceCode);
  assert.equal(another.supportedTypes.length,7);
});

test('Boss Arena source gates victory on trusted eligibility and applies feedback once',async()=>{
  const content=createBossArena3dStarter().files.find(f=>f.path==='src/encounter-state.js')!.content;
  const {createEncounter}=await import('data:text/javascript;base64,'+Buffer.from(content).toString('base64'));
  const encounter=createEncounter();
  for(let i=0;i<3;i++)assert.equal(encounter.hit(),true);
  assert.equal(encounter.view().phase,'question');
  assert.equal(encounter.hit(),false);
  const correct={isCorrect:true,isCompletionOnly:false,score:1};
  assert.equal(encounter.outcome(correct),true);
  assert.equal(encounter.outcome(correct),false);
  assert.equal(encounter.advance(),true);
  assert.equal(encounter.finishPerfect(),false);
  encounter.configure({eligible:true,perfect:true});
  assert.equal(encounter.finishPerfect(),true);
  assert.equal(encounter.view().phase,'victory');
});
