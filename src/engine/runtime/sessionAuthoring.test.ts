import test from 'node:test';
import assert from 'node:assert/strict';
import {ACTIVE_STUDY_ITEM_TYPES} from '../../types/study';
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
