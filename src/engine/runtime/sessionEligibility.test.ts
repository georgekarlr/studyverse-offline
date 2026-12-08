import test from 'node:test';
import assert from 'node:assert/strict';
import {createSessionSampleQueue,createSessionStarter} from './sessionAuthoring';
import {sessionGameEligibility} from './sessionEligibility';
import {buildSessionSandboxDocument} from './sessionSandboxDocument';
import {SESSION_MANIFEST_TAG,SESSION_CONFIG_TAG,SESSION_GUEST_TOKEN_SLOT,type SessionRunnableManifest} from './sessionRunnableContract';
import type {GameModuleRecord} from '../../types/study';
const starter=createSessionStarter(['multiple_choice','flashcard']);
const game:GameModuleRecord={id:'session',name:'Session',bundle_name:null,description:'',game_type:'study_session',framework:'vanilla',supported_types:['multiple_choice'],installed:true,is_builtin:false,source_code:starter.files[0].content,files:starter.files,entry_file:starter.entryFile,created_at:'',updated_at:''};
test('session selection requires every included item, installed source and compatible layout',()=>{
  const queue=createSessionSampleQueue(['multiple_choice','flashcard']);
  assert.deepEqual(sessionGameEligibility(game,queue,'one_at_a_time'),{ok:false,reason:'The game does not support every included item type.',missingTypes:['flashcard']});
  const filtered=queue.map(q=>({...q,included:q.item.item_type==='multiple_choice'}));
  assert.deepEqual(sessionGameEligibility(game,filtered,'one_at_a_time'),{ok:true});
  assert.equal(sessionGameEligibility(game,filtered,'paper_mode').ok,false);
  assert.equal(sessionGameEligibility({...game,installed:false},filtered,'one_at_a_time').ok,false);
  assert.equal(sessionGameEligibility({...game,game_type:'standard_study'},filtered,'one_at_a_time').ok,false);
  assert.equal(sessionGameEligibility({...game,is_compiled_app:true},filtered,'one_at_a_time').ok,false);
  assert.equal(sessionGameEligibility({...game,supported_types:['multiple_choice','multiple_choice']},filtered,'one_at_a_time').ok,false);
  assert.equal(sessionGameEligibility(game,filtered,'one_at_a_time',['session']).ok,true);
  assert.equal(sessionGameEligibility({...game,framework:'react'},filtered,'one_at_a_time',['session']).ok,false);
  assert.equal(sessionGameEligibility(game,[],'one_at_a_time').ok,false);
});

test('compiled session eligibility validates manifest, rejects source contamination, assets and incompatible queue',()=>{
  const types:GameModuleRecord['supported_types']=['flashcard','multiple_choice'];
  const manifest:SessionRunnableManifest={format:'studyverse-session-runnable-app',version:1,game_type:'study_session',name:game.name,bundle_name:null,description:'',framework:'vanilla',supported_types:types,built_at:'2026-12-04T00:00:00Z'};
  const guestDocument=buildSessionSandboxDocument({framework:'vanilla',sourceCode:'export function renderSession(ctx){}'},SESSION_GUEST_TOKEN_SLOT);
  const json=(value:unknown)=>JSON.stringify(value).replace(/</g,'\\u003c');
  const compiled_html=SESSION_MANIFEST_TAG+json(manifest)+'</script>'+SESSION_CONFIG_TAG+json({manifest,guestDocument,queue:[]})+'</script>';
  const compiled:GameModuleRecord={...game,supported_types:types,is_compiled_app:true,compiled_html,source_code:'',files:undefined,entry_file:undefined};
  const queue=createSessionSampleQueue(types);
  assert.deepEqual(sessionGameEligibility(compiled,queue,'one_at_a_time'),{ok:true});
  for(const invalid of [{...compiled,name:'Different'},{...compiled,installed:false},{...compiled,source_code:'old source'},{...compiled,compiled_html:'invalid'},{...compiled,is_compiled_app:false},{...compiled,portable_package:'other'},{...compiled,supported_types:['flashcard'] as GameModuleRecord['supported_types']}])assert.equal(sessionGameEligibility(invalid,queue,'one_at_a_time').ok,false);
  assert.equal(sessionGameEligibility(compiled,queue,'paper_mode').ok,false);
  assert.equal(sessionGameEligibility(compiled,queue,'one_at_a_time',[compiled.id]).ok,false);
  assert.equal(sessionGameEligibility(compiled,createSessionSampleQueue(['matching']),'one_at_a_time').ok,false);
});

import {CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,LEGACY_NORMAL_COMPATIBLE_SESSION_REQUIREMENTS} from './sessionCompatibility';
import {SESSION_RUNNABLE_V2_VERSION} from './sessionRunnableContract';

test('session eligibility enforces declared and unmarked session_requirements on launch options and compiled manifests',()=>{
  const queue=createSessionSampleQueue(['multiple_choice']);
  // Unmarked Session Games default to continuous progression and reject standard/review_at_end launches.
  assert.equal(sessionGameEligibility(game,queue,'one_at_a_time',[],{checkMode:'after_answering',encounterMode:'completion'}).ok,true);
  assert.equal(sessionGameEligibility(game,queue,'one_at_a_time',[],{checkMode:'after_answering',encounterMode:'mastery'}).ok,true);
  assert.equal(sessionGameEligibility(game,queue,'one_at_a_time',[],{checkMode:'after_answering',encounterMode:'standard'}).ok,false);
  assert.equal(sessionGameEligibility(game,queue,'one_at_a_time',[],{checkMode:'review_at_end',encounterMode:'completion'}).ok,false);

  const legacyGame:GameModuleRecord={...game,session_requirements:LEGACY_NORMAL_COMPATIBLE_SESSION_REQUIREMENTS};
  assert.equal(sessionGameEligibility(legacyGame,queue,'one_at_a_time',[],{checkMode:'review_at_end',encounterMode:'standard'}).ok,true);

  const malformedGame={...game,session_requirements:{progressionPolicy:'continuous_only',allowedEncounterModes:['standard'],defaultEncounterMode:'standard'}} as unknown as GameModuleRecord;
  assert.equal(sessionGameEligibility(malformedGame,queue,'one_at_a_time',[],{checkMode:'after_answering',encounterMode:'completion'}).ok,false);

  const continuousGame:GameModuleRecord={...game,session_requirements:CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS};
  assert.equal(sessionGameEligibility(continuousGame,queue,'one_at_a_time',[],{checkMode:'after_answering',encounterMode:'completion'}).ok,true);
  assert.equal(sessionGameEligibility(continuousGame,queue,'one_at_a_time',[],{checkMode:'after_answering',encounterMode:'mastery'}).ok,true);
  assert.equal(sessionGameEligibility(continuousGame,queue,'one_at_a_time',[],{checkMode:'review_at_end',encounterMode:'completion'}).ok,false);
  assert.equal(sessionGameEligibility(continuousGame,queue,'one_at_a_time',[],{checkMode:'after_answering',encounterMode:'standard'}).ok,false);

  const v2Manifest:SessionRunnableManifest={format:'studyverse-session-runnable-app',version:SESSION_RUNNABLE_V2_VERSION,game_type:'study_session',name:game.name,bundle_name:null,description:'',framework:'vanilla',supported_types:['multiple_choice'],session_requirements:CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,built_at:'2026-12-04T00:00:00Z'};
  const guestDocument=buildSessionSandboxDocument({framework:'vanilla',sourceCode:'export function renderSession(ctx){}'},SESSION_GUEST_TOKEN_SLOT);
  const json=(value:unknown)=>JSON.stringify(value).replace(/</g,'\\u003c');
  const compiledHtml=SESSION_MANIFEST_TAG+json(v2Manifest)+'</script>'+SESSION_CONFIG_TAG+json({manifest:v2Manifest,guestDocument,queue:[]})+'</script>';
  const compiledV2:GameModuleRecord={...continuousGame,supported_types:['multiple_choice'],is_compiled_app:true,compiled_html:compiledHtml,source_code:'',files:undefined,entry_file:undefined};
  assert.equal(sessionGameEligibility(compiledV2,queue,'one_at_a_time',[],{checkMode:'after_answering',encounterMode:'mastery'}).ok,true);
  assert.equal(sessionGameEligibility({...compiledV2,session_requirements:undefined},queue,'one_at_a_time').ok,false);
});
