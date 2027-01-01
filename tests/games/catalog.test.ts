import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {buildLocalPlayCanvasBundle} from '../../scripts/build-renderer-packages.mjs';
import {compileMultiFileRuntime} from '../../src/engine/multiFileBundler';
import {getUniversalAssetFormatSpec} from '../../src/engine/runtime/assets/assetFormatRegistry';
import {buildGuestAssetRuntimeScript} from '../../src/engine/runtime/assets/guestAssetRuntime';
import {LOCAL_PLAYCANVAS_PATH, loadRequiredPackageBundles} from '../../src/engine/runtime/localPackageBundles';
import {playCanvasTemplate} from '../../src/engine/runtime/playCanvasTemplate';
import {resolveModuleGraph} from '../../src/engine/runtime/universal/moduleGraphResolver';

const root=fileURLToPath(new URL('../../games/',import.meta.url));
const standard='standard-study-games', session='study-session-games';

// Exact pre-migration diagnostics. Delete a row when its project moves to
// the current SDK. New errors and missing projects always fail the check.
const shared=['platform-display.js','startup-errors.js'];
const crystal=['src/platform-display.js','src/rendering/pose-work.js'];
const pending=new Map([
  [standard+'/car-parking-3d-playcanvas',shared],
  [standard+'/cargo-crane-3d-playcanvas',shared],
  [standard+'/maze-3d-playcanvas',shared],
  [standard+'/crystal-arena-3d-playcanvas',crystal],
  [session+'/boss-arena-3d-playcanvas',['src/platform-display.js','src/scene.js']],
  [session+'/breakwater-rush-3d-playcanvas',['src/scene.js']],
  [session+'/crystal-arena-3d-playcanvas',crystal],
  [session+'/crystal-boss-arena-3d-playcanvas',['src/rendering/playcanvas-scene.js','src/rendering/pose-scheduler.js']],
]);

function readProject(folder:string) {
  const dir=join(root,folder);
  const read=(path:string)=>readFileSync(join(dir,path),'utf8');
  const {framework,entry_file:entryFile}=JSON.parse(read('studyverse.game.json'));
  assert.equal(framework,'vanilla');
  const files=[], assetManifest=[];
  for (const name of readdirSync(dir,{recursive:true,encoding:'utf8'})) {
    const path=name.replaceAll('\\','/');
    const info=statSync(join(dir,path));
    if (!info.isFile() || path==='studyverse.game.json' || path.startsWith('.')) continue;
    if (/\.(js|css|json)$/i.test(path)) files.push({path,content:read(path)});
    else assetManifest.push({path,byteLength:info.size,mimeType:getUniversalAssetFormatSpec(path).mimeType});
  }
  return {framework:'vanilla' as const,entryFile,files,sourceCode:read(entryFile),assetManifest};
}

test('Compile the combined catalog with the platform PlayCanvas package',async t=>{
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
  for (const key of pending.keys()) assert.ok(folders.includes(key),key);
  assert.ok(folders.length>=8);
  for (const folder of folders) await t.test(folder,child=>{
    const project=readProject(folder);
    const analysis=resolveModuleGraph({...project,allowBundledPackages:true});
    const compile=()=>compileMultiFileRuntime({...project,analysis,packageBundles});
    const errors=analysis.diagnostics.filter(d=>d.severity==='error');
    const baseline=pending.get(folder);
    if (!baseline || !errors.length) {
      assert.ok(compile().resolvedGraph.playCanvasImports.includes('AppBase'));
      return;
    }
    const expected=baseline.map((path,i)=>[path,i===0 ?
      'Use AppBase with AppOptions instead of Application.' :
      "Use named imports or named re-exports for studyverse/sdk. Example: import { registerPlayCanvasApp } from 'studyverse/sdk';"]);
    assert.deepEqual(errors.map(d=>[d.filePath,d.message]).sort(),expected.sort());
    assert.throws(compile,{message:errors[0].message});
    child.diagnostic('Migration pending. SDK 11 rejected '+baseline.join(', ')+'.');

    // These are actual project inputs. No game code is rewritten or executed.
    const methods=['has','getMetadata'];
    if (project.assetManifest.some(f=>f.path.endsWith('.bin'))) methods.push('readArrayBuffer');
    if (project.assetManifest.some(f=>f.path.endsWith('.glb'))) methods.push('loadModel');
    assert.deepEqual(analysis.assetMethods?.slice().sort(),methods.sort());
    const source=buildGuestAssetRuntimeScript({tokenExpr:'"test"',methods:analysis.assetMethods,manifest:project.assetManifest});
    assert.doesNotMatch(source,/__cachedAssetUrls|__loadProgressive|__createStreamedLod|__createLod/);
  });
});
