import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {buildLocalPlayCanvasBundle} from '../../scripts/build-renderer-packages.mjs';
import {compileMultiFileRuntime} from '../../src/engine/multiFileBundler';
import {getUniversalAssetFormatSpec,validateUniversalAssetBytes} from '../../src/engine/runtime/assets/assetFormatRegistry';
import {buildGuestAssetRuntimeScript} from '../../src/engine/runtime/assets/guestAssetRuntime';
import {LOCAL_PLAYCANVAS_PATH, loadRequiredPackageBundles} from '../../src/engine/runtime/localPackageBundles';
import {parseSessionRequirements} from '../../src/engine/runtime/sessionCompatibility';
import {playCanvasTemplate} from '../../src/engine/runtime/playCanvasTemplate';
import {resolveModuleGraph} from '../../src/engine/runtime/universal/moduleGraphResolver';
import {checkScene} from './sceneSmoke';

const root=fileURLToPath(new URL('../../games/',import.meta.url));
const standard='standard-study-games', session='study-session-games';

const catalog=[
  ...['car-parking','cargo-crane','maze','crystal-arena'].map(name=>standard+'/'+name+'-3d-playcanvas'),
  ...['boss-arena','breakwater-gauntlet','breakwater-rush','crystal-arena','crystal-boss-arena'].map(name=>session+'/'+name+'-3d-playcanvas'),
];

function readProject(folder:string) {
  const dir=join(root,folder);
  const read=(path:string)=>readFileSync(join(dir,path),'utf8');
  const {framework,entry_file:entryFile,game_type,session_requirements}=JSON.parse(read('studyverse.game.json'));
  assert.equal(game_type,folder.startsWith(session+'/')?'study_session':'standard_study');
  if (game_type==='study_session') assert.ok(parseSessionRequirements(session_requirements));
  assert.equal(framework,'vanilla');
  const files=[], assetManifest=[];
  for (const name of readdirSync(dir,{recursive:true,encoding:'utf8'})) {
    const path=name.replaceAll('\\','/');
    const info=statSync(join(dir,path));
    if (!info.isFile() || path==='studyverse.game.json' || path.startsWith('.')) continue;
    if (/\.(js|css|json)$/i.test(path)) files.push({path,content:read(path)});
    else {
      if(path.endsWith('.glb')) validateUniversalAssetBytes(path,readFileSync(join(dir,path)),{strictSessionGlb:true});
      assetManifest.push({path,byteLength:info.size,mimeType:getUniversalAssetFormatSpec(path).mimeType});
    }
  }
  return {framework:'vanilla' as const,entryFile,files,sourceCode:read(entryFile),assetManifest};
}

test('Compile and run the combined catalog with the platform PlayCanvas package',async t=>{
  const engine=await buildLocalPlayCanvasBundle();
  t.mock.method(globalThis,'fetch',async (path:string)=>{
    assert.equal(path,LOCAL_PLAYCANVAS_PATH);
    return new Response(engine);
  });
  const packageBundles=await loadRequiredPackageBundles(['playcanvas']);
  const native=compileMultiFileRuntime({framework:'vanilla',entryFile:'main.js',
    sourceCode:playCanvasTemplate('procedural'),packageBundles});
  assert.ok(native.resolvedGraph.playCanvasImports.includes('AppBase'));

  const folders=[standard,session].flatMap(category=>readdirSync(join(root,category),{withFileTypes:true})
    .filter(d=>d.isDirectory()).map(d=>category+'/'+d.name));
  for (const key of catalog) assert.ok(folders.includes(key),key);
  for (const folder of folders) await t.test(folder,async()=>{
    const project=readProject(folder);
    const analysis=resolveModuleGraph({...project,allowBundledPackages:true});
    assert.deepEqual(analysis.diagnostics.filter(d=>d.severity==='error'),[]);
    const compiled=compileMultiFileRuntime({...project,analysis,packageBundles});
    const {resolvedGraph}=compiled;
    const pc=resolvedGraph.playCanvasImports;
    for (const name of ['AppBase','AppOptions','createGraphicsDevice','CameraComponentSystem','RenderComponentSystem'])
      assert.ok(pc.includes(name),name);
    assert.ok(resolvedGraph.sdkImports.includes('registerPlayCanvasApp'));
    assert.ok(!pc.includes('Application'));
    if (catalog.includes(folder)) {
      const course=folder.includes('/breakwater-');
      assert.equal(pc.includes('AnimComponentSystem'),course||folder.includes('arena-3d-'));
      assert.equal(pc.includes('LightComponentSystem'),!folder.includes('/breakwater-rush-'));
      assert.equal(pc.includes('SoundManager'),course || folder.includes('/crystal-'));
    }

    const methods=['has','getMetadata'];
    if (project.assetManifest.some(f=>f.path.endsWith('.bin'))) methods.push('readArrayBuffer');
    if (project.assetManifest.some(f=>f.path.endsWith('.glb'))) methods.push('loadModel');
    if (project.assetManifest.some(f=>f.path.endsWith('.jpg'))) methods.push('loadTexture');
    assert.deepEqual(analysis.assetMethods?.slice().sort(),methods.sort());
    const source=buildGuestAssetRuntimeScript({tokenExpr:'"test"',methods:analysis.assetMethods,manifest:project.assetManifest});
    assert.doesNotMatch(source,/__cachedAssetUrls|__loadProgressive|__createStreamedLod|__createLod/);
    if (catalog.includes(folder)) {
      await checkScene(root,folder,compiled,source,project.assetManifest);
      await checkScene(root,folder,compiled,source,project.assetManifest,true);
    }
  });
});
