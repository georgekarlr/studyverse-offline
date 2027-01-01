import assert from 'node:assert/strict';
import test from 'node:test';
import {resolveModuleGraph} from '../../src/engine/runtime/universal/moduleGraphResolver';
import {buildGuestAssetRuntimeScript,selectInlineAssets} from '../../src/engine/runtime/assets/guestAssetRuntime';

function graph(content:string, helper='') {
  return resolveModuleGraph({entryFile:'main.js',files:[
    {path:'main.js',content},
    {path:'tools.js',content:helper},
    {path:'unused.js',content:'window.StudyVerseAssets[key]();'},
  ]});
}

test('A window used by input and listener helpers adds no asset dependencies',()=>{
  for (const code of [
    "import {Keyboard as Keys} from 'playcanvas'; export function setup(target=window){return new Keys(target);}",
    "const listen=(target,type,fn)=>target.addEventListener(type,fn); listen(window,'resize',resize);",
    "function on(t){t.addEventListener('blur',f);return ()=>t.removeEventListener('blur',f)} on(self);",
    "function bind(target=window){target.addEventListener('blur',f)}",
    "function bind(window){return window[key]} bind(mock);",
    "function draw(StudyVerseAssets){return StudyVerseAssets[method]()} draw(mock);",
  ]) assert.deepEqual(graph(code).assetMethods,[],code);
  const linked=graph("import {mount as make} from './tools.js'; const ui=make();ui.listen(window,'blur',pause);",
    'export function mount(){function listen(node,key,fn){node.addEventListener(key,fn)}return {listen}}');
  assert.deepEqual(linked.assetMethods,[]);
});

test('Only proven methods cross helper boundaries, including aliases and parameter defaults',()=>{
  const g=graph(`import {read as open} from './tools.js';
    const path='ship.glb', api=window.StudyVerseAssets;
    if(api?.has(path))open(api,path);
    function unused(api){return api[key]();}
    function listen(target=window){return target.StudyVerseAssets.getStats();}
  `, 'export async function read(store,path){return store.loadModel(app,path);}');
  assert.deepEqual(g.assetMethods?.slice().sort(),['getStats','has','loadModel']);
  assert.deepEqual(graph("getHost().StudyVerseAssets?.readText('notes')").assetMethods,['readText']);
  assert.deepEqual(graph("document.defaultView['StudyVerseAssets'].getStats()").assetMethods,['getStats']);
  const ship={path:'ship.glb',mimeType:'model/gltf-binary',byteLength:200,
    modelGpu:{geometryBytes:60,uint8Indices:0,images:[]}};
  const manifest=[ship,{path:'map.png',mimeType:'image/png',byteLength:1024}];
  assert.deepEqual(selectInlineAssets(manifest,g),[ship]);
  const code=buildGuestAssetRuntimeScript({tokenExpr:'"test"',methods:g.assetMethods,manifest});
  assert.match(code,/__loadEngineAsset/);
  assert.doesNotMatch(code,/__createLod|__cachedAssetUrls|__loadProgressive|__loadTexture/);
});

test('Dynamic access, escaping targets and mutable helpers retain the complete API',()=>{
  for (const code of [
    'forward(window)', 'window[unknown]', 'document.defaultView[key]', 'const w=window; w[key]();',
    'const w=window;send(w)', 'const a=StudyVerseAssets; send(a)',
    'function listen(w){return w.StudyVerseAssets[key]} listen(window);',
    'function listen(w){return arguments[0][key]} listen(window);',
    'function forward(w=window){return w[key]}',
    'let send=api=>api.has(path);send=other;send(StudyVerseAssets);',
    'const get=api=>api[method]();get(window.StudyVerseAssets);',
    'const { ...rest }=StudyVerseAssets; use(rest)',
    'export const active=window.StudyVerseAssets;',
    'function listen(w){return w.addEventListener("focus",fn)} listen=other; listen(window);',
    'const object=unknown();object.listen(window,"blur",fn);',
  ]) {
    const result=graph(code);
    assert.equal(result.assetMethods,undefined,code);
    assert.equal(result.usesAssetWorker,false,code);
  }
  const dynamic=graph("import {use} from './tools.js'; use(window.StudyVerseAssets);",
    'export function use(api){return api[method](path)}');
  assert.equal(dynamic.assetMethods,undefined);
  assert.equal(dynamic.usesAssetWorker,false);
});

test('A reachable explicit worker call through a local parameter keeps its permission',()=>{
  const result=graph('function start(api){return api.runWasm(path)} start(StudyVerseAssets);');
  assert.equal(result.usesAssetWorker,true);
  assert.deepEqual(result.assetMethods,['runWasm']);
  const hidden=graph('if(typeof window!=="undefined") window.addEventListener("blur",fn);',
    'export const run=()=>StudyVerseAssets.runWasm(path);');
  assert.equal(hidden.usesAssetWorker,false);
  assert.deepEqual(hidden.assetMethods,[]);
});
