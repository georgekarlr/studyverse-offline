import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSessionRunnableApp} from './sessionRunnableImport';
import {buildSessionSandboxDocument,SESSION_DOCUMENT_PREFIX} from './sessionSandboxDocument';
import {SESSION_MANIFEST_TAG,SESSION_CONFIG_TAG,SESSION_GUEST_TOKEN_SLOT,instantiateSessionGuest,type SessionRunnableManifest} from './sessionRunnableContract';
import {createSessionStarter} from './sessionAuthoring';
import {SESSION_FRAMEWORKS} from './sessionFrameworkPolicy';
import {parseRunnableAppHtml,buildRunnableAppHtml} from '../runnableAppBuilder';

function artifact(manifest:unknown,guestDocument:string,configManifest=manifest,queue:unknown[]=[]){
  const json=(v:unknown)=>JSON.stringify(v).replace(/</g,'\\u003c');
  return SESSION_MANIFEST_TAG+json(manifest)+'</script>'+SESSION_CONFIG_TAG+json({manifest:configManifest,guestDocument,queue})+'</script><script>throw Error("outer host must never run");</script>';
}
const manifest:SessionRunnableManifest={format:'studyverse-session-runnable-app',version:1,game_type:'study_session',name:'Session',bundle_name:null,description:'',framework:'vanilla',supported_types:['flashcard','multiple_choice'],built_at:'2026-12-04T00:00:00Z'};
test('session import accepts each generated guest, drops outer host and sample queue, and replaces token',()=>{
  for(const {id:framework} of SESSION_FRAMEWORKS){
    const starter=createSessionStarter(manifest.supported_types,framework);
    const guest=buildSessionSandboxDocument({framework,sourceCode:'',...starter},SESSION_GUEST_TOKEN_SLOT);
    const info={...manifest,framework};
    const raw=artifact(info,guest,info,[{private_probe:'IGNORED_QUEUE'}]);
    const parsed=parseSessionRunnableApp(raw);
    assert.deepEqual(parsed.manifest,info);
    assert.deepEqual(Object.keys(parsed).sort(),['guestDocument','manifest']);
    assert.equal(parsed.guestDocument,guest);
    assert.doesNotMatch(JSON.stringify(parsed),/IGNORED_QUEUE|outer host must never run/);
    assert.ok(Object.isFrozen(parsed.manifest.supported_types));
    const fresh=instantiateSessionGuest(parsed.guestDocument,'fresh-token');
    assert.match(fresh,/const token="fresh-token",version=/);
    assert.ok(fresh.startsWith(SESSION_DOCUMENT_PREFIX));
    assert.equal(parseRunnableAppHtml(raw).ok,false);
  }
});
test('rejects invalid session manifests, mismatched config, missing early CSP and ambiguous token slots',()=>{
  const guest=buildSessionSandboxDocument({framework:'vanilla',sourceCode:'export function renderSession(ctx){}'},SESSION_GUEST_TOKEN_SLOT);
  for(const bad of [
    {...manifest,version:2},{...manifest,game_type:'standard_study'},{...manifest,framework:'unknown'},{...manifest,supported_types:['flashcard','flashcard']},{...manifest,extra:true},
  ])assert.throws(()=>parseSessionRunnableApp(artifact(bad,guest)));
  assert.throws(()=>parseSessionRunnableApp(artifact(manifest,guest,{...manifest,name:'Different'})),/match/);
  assert.throws(()=>parseSessionRunnableApp(artifact(manifest,guest.replace(SESSION_DOCUMENT_PREFIX,'<!doctype html>'))),/isolated/);
  assert.throws(()=>parseSessionRunnableApp(artifact(manifest,guest.replace(SESSION_GUEST_TOKEN_SLOT,'wrong'))),/token slot/);
  assert.throws(()=>parseSessionRunnableApp(artifact(manifest,guest.replace('</script></body>', 'const token="'+SESSION_GUEST_TOKEN_SLOT+'",version=1;</script></body>'))),/token slot/);
  const raw=artifact(manifest,guest);
  assert.throws(()=>parseSessionRunnableApp(raw+raw),/duplicate/);
  assert.throws(()=>parseSessionRunnableApp('x'.repeat(10*1024*1024+1)),/limit/);
  const standard=buildRunnableAppHtml({name:'Standard',framework:'vanilla',supportedType:'flashcard',sourceCode:'export function renderGame(ctx){}'});
  assert.throws(()=>parseSessionRunnableApp(standard),/metadata/);
  assert.equal(parseRunnableAppHtml(standard).ok,true);
});

import {buildPreparedSessionRunnableApp} from './sessionRunnableBuilder';
import {CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS} from './sessionCompatibility';

test('v2 session runnable manifest preserves session_requirements and excludes incompatible standalone modes',async()=>{
  const prevFetch=globalThis.fetch;
  globalThis.fetch=async(input:RequestInfo|URL)=>{
    if(String(input)==='/assets/studyverse-session-host-v1.js'){
      return new Response('/* stub */window.StudyVerseSessionStandalone={startStandaloneSession(){}};');
    }
    throw new Error('Unexpected fetch: '+String(input));
  };
  try{
    const starter=createSessionStarter(['flashcard','multiple_choice'],'vanilla');
    const html=await buildPreparedSessionRunnableApp({
      name:'Continuous Session',
      framework:'vanilla',
      supportedTypes:['flashcard','multiple_choice'],
      sessionRequirements:CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
      sourceCode:'',
      ...starter,
    });
    const parsed=parseSessionRunnableApp(html);
    assert.equal(parsed.manifest.version,2);
    assert.deepEqual(parsed.manifest.session_requirements,CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS);
    assert.equal(Object.isFrozen(parsed.manifest.session_requirements),true);
    assert.doesNotMatch(html,/<option value="review_at_end"/);
    assert.doesNotMatch(html,/<option value="after_answering"/);
    assert.match(html,/<option value="encounter_completion" selected>/);
    assert.match(html,/<option value="encounter_mastery">/);

    const legacyHtml=await buildPreparedSessionRunnableApp({
      name:'Legacy Normal Only Session',
      framework:'vanilla',
      supportedTypes:['flashcard','multiple_choice'],
      sessionRequirements:LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS,
      sourceCode:'',
      ...starter,
    });
    const parsedLegacy=parseSessionRunnableApp(legacyHtml);
    assert.deepEqual(parsedLegacy.manifest.session_requirements,LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS);
    assert.match(legacyHtml,/<option value="review_at_end" selected>/);
    assert.match(legacyHtml,/<option value="after_answering">/);
    assert.doesNotMatch(legacyHtml,/<option value="encounter_completion"/);

    const guest=buildSessionSandboxDocument({framework:'vanilla',sourceCode:'export function renderSession(ctx){}'},SESSION_GUEST_TOKEN_SLOT);
    const badV2={...manifest,version:2 as const,session_requirements:{progressionPolicy:'continuous_only',allowedEncounterModes:['standard'],defaultEncounterMode:'standard'}};
    assert.throws(()=>parseSessionRunnableApp(artifact(badV2,guest)));
  }finally{
    globalThis.fetch=prevFetch;
  }
});
