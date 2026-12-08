import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareCandidateAssetBytes} from './assetPreflight';
import {prepareSessionAssetCandidate,assertSessionAssetCandidate} from './sessionAssetPreparation';
import {SESSION_ASSET_LIMITS} from './sessionAssetInspection.js';
import {createSessionStarter} from './sessionAuthoring';
import type {GameModuleRecord} from '../../types/study';

test('staged asset candidate is bound to source, metadata and asset revision',async()=>{
 const starter=createSessionStarter(['flashcard'],'vanilla');
 const module={id:'test-session',name:'Candidate',game_type:'study_session',framework:'vanilla',supported_types:['flashcard'],is_builtin:false,installed:false,files:starter.files,entry_file:starter.entryFile,source_code:starter.files.find(f=>f.path===starter.entryFile)!.content} as GameModuleRecord;
 const png=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='),c=>c.charCodeAt(0));
 const assets=await prepareCandidateAssetBytes([{path:'assets/hero.png',bytes:png}],[],SESSION_ASSET_LIMITS.assets);
 const decoder=async()=>({width:1,height:1});
 const candidate=await prepareSessionAssetCandidate(module,assets,'revision-a',decoder);
 assert.equal(candidate.renderer,'native');
 assertSessionAssetCandidate(module,candidate,'revision-a');
 assert.throws(()=>assertSessionAssetCandidate(module,{...candidate},'revision-a'),/another project revision/i);
 assert.throws(()=>assertSessionAssetCandidate(module,candidate,'revision-b'),/another project revision/i);
 assert.throws(()=>assertSessionAssetCandidate({...module,id:'other'},candidate,'revision-a'),/another project revision/i);
 assert.throws(()=>assertSessionAssetCandidate({...module,supported_types:['multiple_choice']},candidate,'revision-a'),/another project revision/i);
 await assert.rejects(()=>prepareSessionAssetCandidate({...module,game_type:'standard_study'},assets,null,decoder),/editable Vanilla Session/i);
 assets[0].bytes[30]^=1;
 await assert.rejects(()=>prepareSessionAssetCandidate(module,assets,'revision-a',decoder),/integrity mismatch/i);
});
