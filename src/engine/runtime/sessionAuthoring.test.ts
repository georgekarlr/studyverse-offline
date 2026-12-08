import test from 'node:test';
import assert from 'node:assert/strict';
import {ACTIVE_STUDY_ITEM_TYPES,type CanonicalStudyItem,type LearnerAnswer} from '../../types/study';
import {createSessionController,SESSION_PROTOCOL_VERSION} from './sessionController';
import {createSessionSampleQueue,createSessionStarter,validateSessionSupportedTypes} from './sessionAuthoring';
import {buildSessionSandboxDocument} from './sessionSandboxDocument';
import {createBossArena3dStarter} from './bossArena3dStarter';
import {assertSessionSourceFiles} from './sessionSourceValidation';
import {normalizeGameAnswer,projectPublicGameItem} from '../localHtmlModuleSdk';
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


// Minimal DOM doubles keep this test dependency-free. Actual focus, input and WebGL
// behavior still require a real browser. Only test code executes the trusted fixture.
test('Boss Arena question controls produce host-normalized answers for all seven public sample types',()=>{
  class ElementDouble {
    children:ElementDouble[]=[];
    events:Record<string,(event:{preventDefault:()=>void})=>void>={};
    value='';type='';disabled=false;hidden=false;checked=false;
    constructor(readonly tag:string){}
    append(...nodes:ElementDouble[]){this.children.push(...nodes);}
    replaceChildren(...nodes:ElementDouble[]){this.children=nodes;}
    setAttribute(){}
    addEventListener(type:string,fn:(event:{preventDefault:()=>void})=>void){this.events[type]=fn;}
    fire(type:string){if(type==='click'&&this.disabled)return;this.events[type]?.({preventDefault(){}});}
  }
  const descendants=(node:ElementDouble,tag:string):ElementDouble[]=>[
    ...(node.tag===tag?[node]:[]),...node.children.flatMap(child=>descendants(child,tag)),
  ];
  const source=createBossArena3dStarter().files.find(f=>f.path==='src/questions.js')!.content;
  const document={createElement:(tag:string)=>new ElementDouble(tag)};
  const renderQuestion=new Function('document',source.replace(/^export function /gm,'function ')+'\nreturn renderQuestion;')(document);
  const queue=createSessionSampleQueue(ACTIVE_STUDY_ITEM_TYPES);
  for(const entry of queue){
    const item=projectPublicGameItem(entry.item.data);
    const root=new ElementDouble('div');
    let submitted:ReturnType<typeof normalizeGameAnswer>|undefined;
    renderQuestion(root,item,(answer:unknown)=>{submitted=normalizeGameAnswer(item,answer);});
    const form=descendants(root,'form')[0];
    assert.ok(form,item.item_type);
    const inputs=descendants(form,'input');
    const selects=descendants(form,'select');
    switch(item.item_type){
      case 'flashcard':descendants(form,'button')[0].fire('click');break;
      case 'multiple_choice':inputs[0].checked=true;break;
      case 'multiple_select':inputs.forEach(input=>{input.checked=true;});break;
      case 'short_answer':case 'fill_blank':inputs.forEach(input=>{input.value='Sample answer';});break;
      case 'matching':selects.forEach((select,index)=>{
        // Each select contains a blank option followed by public right-side choices.
        select.value=descendants(select,'option')[index+1].value;
      });break;
    }
    // The production opaque iframe has allow-scripts but not allow-forms.
    // Clicking the explicit action must submit without any native submit event.
    const submitButton=descendants(form,'button').at(-1)!;
    assert.equal(submitButton.type,'button');
    submitButton.fire('click');
    assert.ok(submitted,'Host normalizer must accept '+item.item_type+' through a direct button action');
  }
});


// Only the trusted test fixture reads its answer keys. The vendored guest
// receives public host snapshots and cannot determine its own eligibility.
function correctBossArenaSampleAnswer(item:CanonicalStudyItem):LearnerAnswer{
  switch(item.item_type){
    case 'flashcard':return {kind:'flashcard',reviewed:true};
    case 'multiple_choice':return {kind:'single_choice',choiceId:item.answer_key.evaluator.correct_choice_id};
    case 'multiple_select':return {kind:'multiple_select',choiceIds:[...item.answer_key.evaluator.correct_choice_ids]};
    case 'short_answer':return {kind:'exact_text',answers:[item.answer_key.evaluator.expected]};
    case 'fill_blank':return {kind:'exact_text',answers:item.content.blanks.length===1
      ?[item.answer_key.evaluator.expected]
      :item.content.blanks.map(blank=>item.answer_key.blanks_answers!.find(config=>config.blank_id===blank.id)!.expected)};
    case 'matching':return {kind:'matching_pairs',pairs:item.answer_key.evaluator.correct_pairs.map(pair=>({...pair}))};
    case 'ordering':return {kind:'sequence_order',order:[...item.answer_key.evaluator.correct_order]};
  }
}

test('Boss Arena encounter follows the trusted Completion and Mastery controller through a mixed sample queue',async()=>{
  const source=createBossArena3dStarter().files.find(f=>f.path==='src/encounter-state.js')!.content;
  const {createEncounter}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  for(const mode of ['completion','mastery'] as const){
    const queue=createSessionSampleQueue(ACTIVE_STUDY_ITEM_TYPES);
    const host=createSessionController({queue,supportedTypes:ACTIVE_STUDY_ITEM_TYPES,moduleName:'Boss Arena',token:'boss-arena-protocol-test',
      checkMode:'after_answering',encounterMode:mode,repeatIncorrect:true,showCorrectAnswer:false,now:()=>0});
    const guest=createEncounter(),origin={};
    const send=(type:string,fields:Record<string,unknown>={},revision=host.getState().revision)=>host.handleMessage({
      source:origin,expectedSource:origin,data:{version:SESSION_PROTOCOL_VERSION,token:'boss-arena-protocol-test',type,revision,...fields},
    });
    let attempts=0,finished=false;
    for(let step=0;step<10;step++){
      const state=host.getState();
      guest.configure(state.encounter);
      assert.doesNotMatch(JSON.stringify(state),/answer_key/);
      assert.equal(guest.finishPerfect(),false);
      assert.equal(send('STUDYVERSE_SESSION_REQUEST_FINISH').accepted,false);
      for(let charge=0;charge<3;charge++)assert.equal(guest.hit(),true);
      assert.equal(guest.view().phase,'question');
      const item=queue[state.index].item.data;
      let answer=correctBossArenaSampleAnswer(item);
      if(mode==='mastery'&&state.encounter?.pass===1&&item.item_type==='multiple_choice'){
        const correctId=item.answer_key.evaluator.correct_choice_id;
        answer={kind:'single_choice',choiceId:item.content.options.find(option=>option.id!==correctId)!.id};
      }
      if(attempts===0){
        host.setPaused(true);
        assert.equal(send('STUDYVERSE_SESSION_SUBMIT',{answer}).accepted,false);
        host.setPaused(false);
      }
      const result=send('STUDYVERSE_SESSION_SUBMIT',{answer});
      assert.ok(result.accepted);
      attempts++;
      assert.equal(send('STUDYVERSE_SESSION_SUBMIT',{answer},state.revision).accepted,false);
      const next=result.state;
      assert.ok(next.encounter&&next.feedback);
      guest.configure(next.encounter);
      assert.equal(guest.outcome(next.feedback),true);
      assert.equal(guest.outcome(next.feedback),false);
      assert.equal(next.feedback.correctAnswerDisplay,'');
      assert.equal(guest.advance(),true);
      if(!next.encounter.eligible){
        assert.equal(send('STUDYVERSE_SESSION_NEXT').accepted,true);
        continue;
      }
      assert.equal(next.encounter.perfect,mode==='completion');
      if(mode==='completion')assert.equal(guest.finishPerfect(),true);
      else{
        for(let charge=0;charge<100&&guest.view().phase==='arena';charge++)guest.hit();
        assert.equal(guest.view().phase,'victory');
      }
      assert.equal(send('STUDYVERSE_SESSION_REQUEST_FINISH').accepted,true);
      const done=host.finish('completed');
      assert.ok(done?.encounter);
      assert.equal(done.recordable.length,queue.length);
      assert.equal(done.encounter.attemptCount,attempts);
      assert.equal(done.encounter.pass,mode==='completion'?1:2);
      assert.equal(attempts,mode==='completion'?7:8);
      finished=true;break;
    }
    assert.equal(finished,true);
    host.dispose();
  }
});


import {BOSS_ARENA_REQUIREMENTS,assertSessionLaunchSelection,assertSessionSelection,resolveSessionSelection,validateSessionRequirements} from './sessionRequirements';
import {getSessionSourceRequirements} from './sessionProjectRequirements';

test('session compatibility resolves exact Boss Arena defaults before mounting and rejects invalid explicit launches',()=>{
  const starter=createBossArena3dStarter();
  const requirements=getSessionSourceRequirements(starter);
  assert.deepEqual(requirements,BOSS_ARENA_REQUIREMENTS);
  const renamed={...starter,name:'Renamed game',files:[...starter.files].reverse()};
  assert.deepEqual(getSessionSourceRequirements(renamed),requirements);
  const edited={...starter,files:starter.files.map((f,i)=>i?f:{...f,content:f.content+'\n'})};
  assert.deepEqual(getSessionSourceRequirements(edited),requirements);
  assert.equal(getSessionSourceRequirements({...edited,sessionRequirements:undefined}),undefined);
  assert.deepEqual(getSessionSourceRequirements({...starter,sessionRequirements:undefined}),requirements);
  assert.equal(getSessionSourceRequirements({...starter,sessionRequirements:undefined,entryFile:'other.js'}),undefined);
  assert.equal(getSessionSourceRequirements({...starter,sessionRequirements:undefined,files:[]}),undefined);
  assert.deepEqual(resolveSessionSelection(requirements,{checkMode:'review_at_end',progression:'standard'}),{checkMode:'after_answering',progression:'completion'});
  assert.deepEqual(resolveSessionSelection(requirements,{checkMode:'review_at_end',progression:'mastery'}),{checkMode:'after_answering',progression:'mastery'});
  assert.deepEqual(resolveSessionSelection(undefined,{checkMode:'review_at_end',progression:'standard'}),{checkMode:'review_at_end',progression:'standard'});
  assert.deepEqual(resolveSessionSelection(undefined,{checkMode:'review_at_end',progression:'completion'}),{checkMode:'after_answering',progression:'completion'});
  assert.throws(()=>assertSessionSelection(requirements,{checkMode:'after_answering',progression:'standard'}),/requires Continuous/);
  assert.throws(()=>assertSessionSelection(requirements,{checkMode:'review_at_end',progression:'mastery'}),/immediate checking/);
  assert.doesNotThrow(()=>assertSessionSelection(requirements,{checkMode:'after_answering',progression:'mastery'}));
  assert.doesNotThrow(()=>assertSessionSelection(undefined,{checkMode:'review_at_end',progression:'standard'}));
});

test('session requirements declarations reject invalid or unknown metadata',()=>{
  assert.equal(validateSessionRequirements(undefined),undefined);
  assert.deepEqual(validateSessionRequirements(BOSS_ARENA_REQUIREMENTS),BOSS_ARENA_REQUIREMENTS);
  for(const invalid of [null,[],{},'continuous_only',{...BOSS_ARENA_REQUIREMENTS,version:2},{...BOSS_ARENA_REQUIREMENTS,defaultMode:'standard'},{...BOSS_ARENA_REQUIREMENTS,extra:true},Object.create(BOSS_ARENA_REQUIREMENTS)])assert.throws(()=>validateSessionRequirements(invalid),/Invalid session requirements/);
});


test('host launch rejects malformed explicit encounter modes rather than coercing them to normal',()=>{
  for(const mode of [null,'standard','unexpected'])assert.throws(()=>assertSessionLaunchSelection(undefined,{checkMode:'after_answering',encounterMode:mode as never}),/Invalid session progression/);
  assert.throws(()=>assertSessionLaunchSelection(BOSS_ARENA_REQUIREMENTS,{checkMode:'after_answering'}),/requires Continuous/);
  assert.doesNotThrow(()=>assertSessionLaunchSelection(undefined,{checkMode:'review_at_end'}));
  assert.doesNotThrow(()=>assertSessionLaunchSelection(BOSS_ARENA_REQUIREMENTS,{checkMode:'after_answering',encounterMode:'completion'}));
});
