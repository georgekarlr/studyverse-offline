import test from 'node:test';
import assert from 'node:assert/strict';
import { CANONICAL_SEED_FIXTURE } from '../../data/seedStudySet';
import { createP05WebGlFixture } from '../../../tests/browser/p05WebGlFixture';
import { prepareCandidateAssetBytes } from './assetPreflight';
import { prepareNativeWebGlPreviewAssets,prepareSavedNativeWebGlAssets } from './nativeWebGlPreview';
import { prepareStandardStudyRuntime,SANDBOX_CSP_POLICY } from './prepareRuntime';

const item=CANONICAL_SEED_FIXTURE.items.find(i=>i.item_type==='multiple_choice')!;
const limits={assets:{maxFiles:2,maxFileBytes:1024,maxTotalBytes:2048},maxDimension:16,maxTotalPixels:256,maxDocumentBytes:1024*1024};
const png=()=>Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='),c=>c.charCodeAt(0));
const decode=async()=>({width:1,height:1});
async function asset(path='assets/texture.png',bytes=png()) {
  return prepareCandidateAssetBytes([{path,bytes}],[],limits.assets);
}

test('verified textures enter the existing source runtime after CSP and before guest code',async()=>{
  const module=createP05WebGlFixture();
  const bundle=await prepareNativeWebGlPreviewAssets(module,await asset(),limits,decode);
  const result=prepareStandardStudyRuntime({module,item,purpose:'preview',nativeWebGlPreview:bundle});
  assert.ok(result.ok&&result.prepared.transport==='source_html');
  const html=result.prepared.srcDoc;
  assert.ok(html.indexOf(SANDBOX_CSP_POLICY)<html.indexOf('StudyVerseAssets'));
  assert.ok(html.indexOf('StudyVerseAssets')<html.indexOf('P05_DRAW_OK'));
  assert.ok(html.includes('data:image/png;base64,'));
  assert.equal(result.prepared.context.allowPersistence,false);
  const legacy=prepareStandardStudyRuntime({module,item,purpose:'preview'});
  assert.ok(legacy.ok&&legacy.prepared.transport==='source_html');
  assert.equal(legacy.prepared.srcDoc.includes('StudyVerseAssets'),false);
});
test('asset bundle rejects practice, forged bundle, changed source and incompatible transport',async()=>{
  const module=createP05WebGlFixture();
  const bundle=await prepareNativeWebGlPreviewAssets(module,await asset(),limits,decode);
  for(const result of [
    prepareStandardStudyRuntime({module,item,purpose:'practice',nativeWebGlPreview:bundle}),
    prepareStandardStudyRuntime({module,item,purpose:'preview',nativeWebGlPreview:{...bundle}}),
    prepareStandardStudyRuntime({module:{...module,files:module.files!.map(file=>({...file,content:file.content+'\n// changed'}))},item,purpose:'preview',nativeWebGlPreview:bundle}),
    prepareStandardStudyRuntime({module:{...module,id:'different'},item,purpose:'preview',nativeWebGlPreview:bundle}),
    prepareStandardStudyRuntime({module:{...module,is_compiled_app:true,compiled_html:'not an app'},item,purpose:'preview',nativeWebGlPreview:bundle}),
  ]){assert.equal(result.ok,false);if(!result.ok)assert.equal(result.code,'invalid_runtime_assets');}
});
test('texture integrity, aggregate decoded pixels and decoder dimension checks reject before delivery',async()=>{
  const module=createP05WebGlFixture();
  const damaged=await asset();damaged[0].bytes[30]^=1;
  await assert.rejects(()=>prepareNativeWebGlPreviewAssets(module,damaged,limits,decode),/integrity mismatch/i);
  const big=png();new DataView(big.buffer).setUint32(16,100000);
  const bigAssets=await asset('large.png',big);
  let called=false;
  await assert.rejects(()=>prepareNativeWebGlPreviewAssets(module,bigAssets,limits,async()=>{called=true;return {width:1,height:1};}),/pixel budget/i);
  assert.equal(called,false);
  const two=await prepareCandidateAssetBytes([{path:'a.png',bytes:png()},{path:'b.png',bytes:png()}],[],limits.assets);
  await assert.rejects(()=>prepareNativeWebGlPreviewAssets(module,two,{...limits,maxTotalPixels:1},decode),/pixel budget/i);
  const good=await asset();
  await assert.rejects(()=>prepareNativeWebGlPreviewAssets(module,good,limits,async()=>({width:2,height:1})),/dimensions/i);
});
test('non-PNG and source collisions rejected; preview document bytes bounded',async()=>{
  const module=createP05WebGlFixture();
  const jpg=await prepareCandidateAssetBytes([{path:'x.jpg',bytes:new Uint8Array([255,216,255,217])}],[],limits.assets);
  await assert.rejects(()=>prepareNativeWebGlPreviewAssets(module,jpg,limits,decode),/only static PNG/i);
  const collision=await asset('src/texture.png');
  const source={...module,files:[...module.files!,{path:'src/texture.png',content:'text'}]};
  await assert.rejects(()=>prepareNativeWebGlPreviewAssets(source,collision,limits,decode),/conflicting/i);
  const bundle=await prepareNativeWebGlPreviewAssets(module,await asset(),{...limits,maxDocumentBytes:64},decode);
  const result=prepareStandardStudyRuntime({module,item,purpose:'preview',nativeWebGlPreview:bundle});
  assert.equal(result.ok,false);if(!result.ok)assert.equal(result.code,'invalid_runtime_assets');
});

test('saved practice texture capability is separate from preview and preserves host grading',async()=>{
  const module={...createP05WebGlFixture(),installed:true};
  const assets=await asset();
  const bundle=await prepareSavedNativeWebGlAssets(module,assets,limits,decode);
  const result=prepareStandardStudyRuntime({module,item,purpose:'practice',checkMode:'review_at_end',nativeWebGlPreview:bundle});
  assert.ok(result.ok&&result.prepared.transport==='source_html');
  assert.equal(result.prepared.context.allowPersistence,true);
  assert.ok(result.prepared.srcDoc.includes('StudyVerseAssets'));
  assert.ok(!result.prepared.srcDoc.includes('"answer_key"'));
  await assert.rejects(()=>prepareSavedNativeWebGlAssets({...module,installed:false},assets,limits,decode),/installed saved/i);
  const preview=await prepareNativeWebGlPreviewAssets(module,assets,limits,decode);
  assert.equal(prepareStandardStudyRuntime({module,item,purpose:'practice',nativeWebGlPreview:preview}).ok,false);
});
