import test from 'node:test';
import assert from 'node:assert/strict';
import { CANONICAL_SEED_FIXTURE } from '../../data/seedStudySet';
import { createP05WebGlFixture } from '../../../tests/browser/p05WebGlFixture';
import { prepareStandardStudyRuntime, SANDBOX_CSP_POLICY } from './prepareRuntime';

test('development-only native WebGL fixture compiles with the existing P04 source runtime', () => {
  const item = CANONICAL_SEED_FIXTURE.items.find((i) => i.item_type === 'multiple_choice')!;
  const result = prepareStandardStudyRuntime({module:createP05WebGlFixture(),item,purpose:'preview'});
  assert.equal(result.ok, true);
  if (!result.ok || result.prepared.transport !== 'source_html') throw new Error('Fixture preparation failed.');
  const doc = result.prepared.srcDoc;
  assert.ok(doc.includes(SANDBOX_CSP_POLICY));
  assert.ok(doc.includes('readPixels'));
  assert.ok(doc.includes('P05_GPU_OBJECTS_RELEASED'));
  assert.equal(doc.includes('"answer_key"'), false);
  assert.equal(result.prepared.context.allowPersistence, false);
});


test('Three.js is gated by explicit local bundle and does not affect legacy compilation',async()=>{
  const {validateProjectFiles,compileMultiFileRuntime}=await import('../multiFileBundler');
  const {localThreeModuleFactory}=await import('./localThreeBundle');
  const source="import * as T from 'three';\nexport function renderGame(ctx) { ctx.container.textContent=T.REVISION; }";
  const files=[{path:'src/main.js',content:source}];
  assert.ok(validateProjectFiles('vanilla',files,'src/main.js').some(d=>d.severity==='error'));
  assert.deepEqual(validateProjectFiles('vanilla',files,'src/main.js',true),[]);
  assert.ok(validateProjectFiles('canvas2d',files,'src/main.js',true).some(d=>d.severity==='error'));
  const legacy=compileMultiFileRuntime({framework:'vanilla',sourceCode:'export function renderGame() {}'});
  assert.ok(!legacy.moduleFactories.join('').includes('StudyVerseThreeModule'));
  assert.throws(()=>localThreeModuleFactory({version:'0.183.2',script:'arbitrary guest code'}),/Prepare the local/);
});


test('Three.js starter uses explicit static imports and keeps all existing item controls',async()=>{
  const {createThreeStarter}=await import('./threeProject');const {projectUsesLocalThree,validateProjectFiles,compileMultiFileRuntime}=await import('../multiFileBundler');
  for(const item of CANONICAL_SEED_FIXTURE.items){const starter=createThreeStarter(item.item_type);const opts={framework:'vanilla' as const,...starter,sourceCode:''};assert.ok(projectUsesLocalThree(opts));assert.deepEqual(validateProjectFiles('vanilla',starter.files,starter.entryFile,true),[]);assert.throws(()=>compileMultiFileRuntime(opts),/Prepare the local/);}
  assert.equal(projectUsesLocalThree({framework:'vanilla',sourceCode:"// import * as T from 'three';\nexport function renderGame() {}"}),false);
});


test('Three.js runnable compilation captures returned cleanup without changing legacy mount behavior',async()=>{
  const {compileMultiFileRuntime}=await import('../multiFileBundler');
  const {loadLocalThreeBundle}=await import('./localThreeBundle');
  const originalFetch=globalThis.fetch;
  try{
    globalThis.fetch=async()=>new Response('/* synthetic local test bundle */ var StudyVerseThreeModule={REVISION:"183"};');
    const threeBundle=await loadLocalThreeBundle();
    const source="import {REVISION} from 'three';\nexport function renderGame(ctx) { return function() {}; }";
    const compiled=compileMultiFileRuntime({framework:'vanilla',sourceCode:source,threeBundle});
    assert.match(compiled.mountCode,/__gameCleanup = fn\(ctx\)/);
    assert.match(compiled.mountCode,/__cleanupFn = __gameCleanup/);
    assert.doesNotMatch(compileMultiFileRuntime({framework:'vanilla',sourceCode:'export function renderGame() {}'}).mountCode,/__gameCleanup/);
  }finally{globalThis.fetch=originalFetch;}
});


test('Babylon.js compilation is explicit, one engine per project, and uses a verified capability',async()=>{
  const {projectUsesLocalBabylon,validateProjectFiles,compileMultiFileRuntime}=await import('../multiFileBundler');
  const {loadLocalBabylonBundle,localBabylonModuleFactory}=await import('./localBabylonBundle');
  const source="import * as B from '@babylonjs/core';\nexport function renderGame(ctx) { return function() {}; }";
  const files=[{path:'src/main.js',content:source}];
  const opts={framework:'vanilla' as const,files,entryFile:'src/main.js',sourceCode:source};
  assert.ok(projectUsesLocalBabylon(opts));
  assert.equal(projectUsesLocalBabylon({...opts,files:[{path:'src/main.js',content:"// import * as B from '@babylonjs/core';\nexport function renderGame() {}"}]}),false);
  assert.ok(validateProjectFiles('vanilla',files,'src/main.js').some(d=>d.severity==='error'));
  assert.deepEqual(validateProjectFiles('vanilla',files,'src/main.js',false,true),[]);
  assert.ok(validateProjectFiles('react',files,'src/main.js',false,true).some(d=>d.severity==='error'));
  assert.throws(()=>compileMultiFileRuntime(opts),/Prepare the local Babylon/);
  assert.throws(()=>localBabylonModuleFactory({version:'9.32.0',script:'guest code'}),/Prepare the local/);
  assert.throws(()=>compileMultiFileRuntime({...opts,files:[{path:'src/main.js',content:"import * as T from 'three';\n"+source}]}),/Choose one local/);
  const oldFetch=globalThis.fetch;
  try{
    globalThis.fetch=async()=>new Response('/* synthetic local test bundle */ var StudyVerseBabylonModule={Engine:{}};');
    const babylonBundle=await loadLocalBabylonBundle();
    const compiled=compileMultiFileRuntime({...opts,babylonBundle});
    assert.ok(compiled.moduleFactories.some(factory=>factory.includes('StudyVerseBabylonModule')));
    assert.match(compiled.mountCode,/__cleanupFn = __gameCleanup/);
    assert.ok(!compileMultiFileRuntime({framework:'vanilla',sourceCode:'export function renderGame() {}'}).moduleFactories.join('').includes('StudyVerseBabylonModule'));
  }finally{globalThis.fetch=oldFetch;}
});


test('Babylon.js starter supports all existing study item types and shared preparation rejects mixed projects',async()=>{
  const {createBabylonStarter,localEngineForProject,prepareLocalEngineSource}=await import('./localEngineProject');
  const {validateProjectFiles,compileMultiFileRuntime}=await import('../multiFileBundler');
  for(const item of CANONICAL_SEED_FIXTURE.items){
    const starter=createBabylonStarter(item.item_type);
    const opts={framework:'vanilla' as const,...starter,sourceCode:''};
    assert.equal(localEngineForProject(opts),'babylon');
    assert.deepEqual(validateProjectFiles('vanilla',starter.files,starter.entryFile,true,true),[]);
    assert.throws(()=>compileMultiFileRuntime(opts),/Prepare the local Babylon/);
  }
  const source="import * as T from 'three';\nimport * as B from '@babylonjs/core';\nexport function renderGame() {}";
  const opts={framework:'vanilla' as const,sourceCode:source};
  assert.equal(localEngineForProject(opts),'mixed');
  assert.ok(validateProjectFiles('vanilla',[{path:'src/main.js',content:source}],'src/main.js',true,true).some(d=>d.message.includes('Choose one local')));
  await assert.rejects(prepareLocalEngineSource(opts),/Choose one local/);
});
