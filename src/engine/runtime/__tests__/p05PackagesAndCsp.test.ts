import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildMultiFileSandboxSrcDoc, compileMultiFileRuntime, validateProjectFiles } from '../../multiFileBundler';
import { buildRunnableAppHtml } from '../../runnableAppBuilder';
import { offlinePackages } from '../../../pwa/offlineGamePackages';
import { resolveModuleGraph } from '../universal/moduleGraphResolver';
import { buildGuestModuleLoaderScript } from '../universal/sandboxBootstrap';
import { UNIVERSAL_SDK_BUILTIN_ID } from '../universal/universalSdkContract';
import {
  listRegisteredPackages,
  resolvePackageSpecifier,
} from '../universal/packageRegistry';
import {
  SANDBOX_CSP_POLICY,
  buildSandboxCspPolicy,
} from '../sandboxPolicy';
import {
  isSupportedBundleId,
  type PackageBundleId,
  LOCAL_PLAYCANVAS_PATH,
  loadPackageBundle,
} from '../localPackageBundles';
import { prepareStandardStudyRuntime } from '../prepareRuntime';
import { buildSessionSandboxDocument } from '../sessionSandboxDocument';
import { buildAdventureSandboxDocument } from '../adventureSandboxDocument';
import { buildIndependentSandboxDocument } from '../independentSandboxDocument';
import type { GameModuleRecord } from '../../../types/study';

test('P05: only PlayCanvas and the built-in study bridge are registered', () => {
  assert.deepEqual(listRegisteredPackages().map(p => p.name).sort(), ['playcanvas','studyverse/sdk']);
  assert.match(resolvePackageSpecifier('howler').reason ?? '', /loadSound/);
  assert.deepEqual(resolvePackageSpecifier('playcanvas').requiredBundleIds, ['playcanvas']);
  assert.equal(resolvePackageSpecifier('playcanvas', {isHtmlEntry:true}).ok, false);
  assert.deepEqual(resolvePackageSpecifier('studyverse/sdk').requiredBundleIds, []);
  assert.deepEqual(offlinePackages.map(pkg => pkg.id), ['playcanvas','basis','ammo']);
  assert.equal(isSupportedBundleId('playcanvas'), true);
  assert.equal(resolvePackageSpecifier('playcanvas/unknown', {}).ok, false);
});

test('CommonJS fails validation before preview or export, including relative and indirect calls',()=>{
  for (const use of ["require('./v.js')","require /* gap */ (name)",'const get=require',
    'module.exports={}', 'exports.renderGame=()=>{}', 'const s=`${require(name)}`', 'requ\\u0069re(name)']) {
    const content='// project\n'+use+';';
    const files=[{path:'main.js',content},{path:'v.js',content:'export const value=1;'}];
    const project={framework:'vanilla' as const,entryFile:'main.js',files,sourceCode:content};
    const diagnostics=validateProjectFiles('vanilla',files,project.entryFile);
    assert.ok(diagnostics.some(d=>d.severity==='error' && d.line===2 && /CommonJS/.test(d.message)),use);
    assert.throws(()=>buildMultiFileSandboxSrcDoc({...project,token:'t',publicItemPayload:{}}),/CommonJS/);
    assert.throws(()=>buildRunnableAppHtml({...project,name:'Test',supportedType:'multiple_choice'}),/CommonJS/);
  }
  const content=`
    // require("ignored")
    const labels={require:"module.exports",exports:/require/};
    export function renderGame(ctx){const local=require=>require(ctx.module);return local(()=>labels.require);}
  `;
  assert.deepEqual(validateProjectFiles('vanilla',[{path:'main.js',content}],'main.js'),[]);
});

test('Preview and export run linked ES imports with the same private loader',async()=>{
  const content=`import {value} from './v.js';
    export function renderGame(ctx){ctx.container.innerHTML=value;}
    export const again=()=>import('./v.js');`;
  const files=[{path:'src/main.js',content},{path:'src/v.js',content:'export const value="Ready";'}];
  const project={framework:'vanilla' as const,entryFile:files[0].path,files,sourceCode:content};
  for (const html of [buildMultiFileSandboxSrcDoc({...project,publicItemPayload:{},token:'t'}),
    buildRunnableAppHtml({...project,name:'Test',supportedType:'multiple_choice'})]) {
    assert.doesNotMatch(html,/__resolveRuntime|__requireFrom|var require\s*=/);
    const root={innerHTML:''};
    const win={addEventListener(){},parent:{postMessage(){}}};
    const doc={getElementById:(id:string)=>id==='game-root' ? root : null};
    for (const [,script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g))
      new Function('window','document',script)(win,doc);
    assert.equal(root.innerHTML,'Ready');
  }
  const compiled=compileMultiFileRuntime({...project,opaqueModuleIds:true});
  const load=new Function(buildGuestModuleLoaderScript(compiled.moduleFactories)+';return load;')();
  const entry=load(compiled.entryModuleId);
  assert.equal((await entry.again()).value,'Ready');
  assert.equal(await entry.again(),await entry.again());
});

test('Compilation checks inline closing tags even in a secondary module before assembly',()=>{
  const files=[{path:'main.js',content:"import './v.js';"},{path:'v.js',content:'export const value="</ScRiPt >";'}];
  const project={framework:'vanilla' as const,entryFile:'main.js',files,sourceCode:files[0].content};
  assert.throws(()=>compileMultiFileRuntime(project),/Invalid inline/);
  for (const build of [buildSessionSandboxDocument,buildAdventureSandboxDocument,buildIndependentSandboxDocument])
    assert.throws(()=>build(project,'t'),/Invalid inline/);
});

function compileSdkImports(content: string, extra: {path:string;content:string}[] = []) {
  const compiled = compileMultiFileRuntime({
    framework:'vanilla',entryFile:'main.js',sourceCode:'',opaqueModuleIds:true,
    files:[{path:'main.js',content},...extra],
  });
  const source = buildGuestModuleLoaderScript(compiled.moduleFactories, 'Module missing');
  const load = new Function(source + '\nreturn load;')();
  return { source, sdk:load(UNIVERSAL_SDK_BUILTIN_ID), entry:()=>load(compiled.entryModuleId) };
}

test('Named SDK imports, aliases and re-exports include one copy of each dependency', () => {
  const {source,sdk,entry} = compileSdkImports(`
    import {createLoop as run, SDK_VERSION} from 'studyverse/sdk';
    import {clock, settings} from './tools.js';
    export function check(){return [run===clock, settings({n:1}).get().n, SDK_VERSION];}
  `,[{path:'tools.js',content:"export { createLoop as clock, createSettings as settings } from 'studyverse/sdk';"}]);
  assert.deepEqual(entry().check(),[true,1,'11.0.0']);
  assert.equal(source.match(/function createLoop\(/g)?.length,1);
  assert.equal(source.match(/function createFixedStep\(/g)?.length,1);
  assert.match(source,/function prewarmShaders\(/);
  assert.doesNotMatch(source,/function (modelAllocations|allocationLedger|disposeSingleResource)\(/);
  assert.doesNotMatch(source,/function (createWorker|createWorldStreamer|createPlayCanvasApp|createAudio|customPoses)\(/);
  assert.equal(sdk.createFixedStep,undefined);
  assert.ok(Object.isFrozen(sdk));
  const loop=sdk.createLoop(()=>{}, {simulate(){}});
  loop.dispose();
});

test('Package imports are statically named while local namespaces and dynamic imports still work',async()=>{
  for (const pkg of ['playcanvas','studyverse/sdk']) {
    for (const clause of ['import * as all from','import api from','import {default as api} from',
      'export * from','export * as all from','import','const api = require(', 'const api = import(']) {
      const content=clause+" '"+pkg+"'"+(clause.endsWith('(')?')':'')+';';
      const graph=resolveModuleGraph({entryFile:'main.js',files:[{path:'main.js',content}]});
      assert.ok(graph.diagnostics.some(d=>d.severity==='error' && /named imports/.test(d.message)),content);
    }
  }
  assert.throws(()=>compileSdkImports("import * as sdk from 'studyverse/sdk';"),/named imports/);
  const {entry}=compileSdkImports("import * as local from './other.js'; export function read(){return [local.v,import('./other.js')];}",
    [{path:'other.js',content:"export {SDK_VERSION as v} from 'studyverse/sdk';"}]);
  const [version,other]=entry().read();
  assert.equal(version,'11.0.0');
  assert.equal((await other).v,version);
});

test('Standalone named SDK services keep their private helpers and omit browser-only clocks', () => {
  const {source,sdk}=compileSdkImports(`
    export {registerGameplayMotion,createWorldStreamer,registerPlayCanvasApp} from 'studyverse/sdk';
  `);
  assert.match(source,/function gameplayMotion\(/);
  assert.match(source,/function createResourceTracker\(/);
  assert.doesNotMatch(source,/function (browserFrameClock|standaloneAudioContext|createLoop|createAudio|frameSections)\(/);
  assert.equal(sdk.createResourceTracker,undefined);
  assert.equal(typeof sdk.registerGameplayMotion,'function');
  assert.equal(sdk.createAnimationScheduler,undefined);
  assert.doesNotMatch(source,/customPoses|animationSamples|animationDeferrals|createAnimationScheduler/);
});

test('P05: retired engines and packages cannot be resolved, loaded or compiled', async () => {
  for (const id of ['three','three/addons','three/webgpu','three/addons/loaders/GLTFLoader.js',
    '@babylonjs/core','@babylonjs/loaders','@babylonjs/gui/2D','@babylonjs/materials','pixi.js',
    'matter-js','@dimforge/rapier2d-compat','@dimforge/rapier3d-compat','@studyverse/decoders']) {
    assert.equal(isSupportedBundleId(id), false);
    await assert.rejects(loadPackageBundle(id as PackageBundleId), /Unsupported offline package/);
    const resolved = resolvePackageSpecifier(id, { allowBundledPackages: true });
    assert.equal(resolved.ok, false);
    assert.match(resolved.reason ?? '', /retired.*PlayCanvas/);
    const source = {
      framework: 'vanilla' as const, entryFile: 'main.js', sourceCode: '',
      files: [{path:'main.js', content:"import * as old from '"+id+"';\nexport function renderGame(){return old;}"}],
    };
    const graph = resolveModuleGraph(source);
    assert.deepEqual(graph.requiredBundleIds, []);
    assert.ok(graph.diagnostics.some(d => d.severity === 'error'));
    assert.throws(() => compileMultiFileRuntime(source), /retired/);
  }
});

test('P05: PlayCanvas runs in every mode without enabling WebAssembly or workers', async () => {
  const graph = resolveModuleGraph({
    entryFile:'main.js',
    files:[{path:'main.js',content:"import {AppBase as pc} from 'playcanvas';\nexport function renderGame(){return pc;}"}],
  });
  assert.deepEqual(graph.requiredBundleIds, ['playcanvas']);
  assert.deepEqual(graph.diagnostics, []);
  assert.equal(graph.requiresWasm, false);
  assert.equal(graph.requiresWorkerBlob, false);
  assert.equal(SANDBOX_CSP_POLICY.includes('wasm-unsafe-eval'), false);
  assert.equal(buildSandboxCspPolicy({ allowWasm: false }).includes('wasm-unsafe-eval'), false);
  assert.equal(buildSandboxCspPolicy({ allowWasm: true }).includes("'wasm-unsafe-eval'"), true);

  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    const rel = url.replace(/^\/+/, '');
    const distFile = path.join(process.cwd(), 'dist', rel);
    if (fs.existsSync(distFile)) {
      return new Response(fs.readFileSync(distFile));
    }
    const stub =
      url === LOCAL_PLAYCANVAS_PATH
        ? '/* stub */\nvar StudyVersePlayCanvasModule={"entries":{"AppBase":"app"},"chunks":{"app":[[],"exports.AppBase=function(){}"]}}'
        : '/* stub */';
    return new Response(stub);
  }) as typeof fetch;

  try {
    const playcanvasBundle = await loadPackageBundle('playcanvas');
    const playcanvasMap = new Map([['playcanvas' as const, playcanvasBundle]]);

    const playcanvasSessionDoc = buildSessionSandboxDocument(
      {
        framework: 'vanilla',
        entryFile: 'src/main.js',
        sourceCode: '',
        files: [
          {
            path: 'src/main.js',
            content: `import {AppBase as PLAYCANVAS} from 'playcanvas';\nexport function renderSession(ctx) { ctx.container.textContent = String(Boolean(PLAYCANVAS)); }`,
          },
        ],
        packageBundles: playcanvasMap,
      },
      'tok-session-pc'
    );
    assert.equal(playcanvasSessionDoc.includes("'wasm-unsafe-eval'"), false);
    assert.doesNotMatch(playcanvasSessionDoc,/function bindPlayCanvas|function engineBinding|__connectPlayCanvas/);
    assert.doesNotMatch(playcanvasSessionDoc,/document\.querySelectorAll\('canvas'\)/);
    assert.doesNotMatch(playcanvasSessionDoc,/function (createLoop|createWorker|createAnimationScheduler|createPlayCanvasApp|createWorldStreamer)\(/);
    const explicitSdk=buildSessionSandboxDocument({
      framework:'vanilla',entryFile:'main.js',sourceCode:'',
      files:[{path:'main.js',content:"import {AppBase as pc} from 'playcanvas'; import {createLoop} from 'studyverse/sdk'; export function renderSession(){return createLoop(()=>pc).dispose;}"}],
      packageBundles:playcanvasMap,
    },'tok-sdk');
    assert.equal(explicitSdk.match(/function createLoop\(/g)?.length,1);
    assert.equal(explicitSdk.match(/function bindPlayCanvas\(/g)?.length,1);
    assert.doesNotMatch(explicitSdk,/function (createWorldStreamer|createAnimationScheduler|createAudio|createWorker)\(/);

    // Both factory orders must share one engine without exposing the connection.
    for (const imports of [
      "import {AppBase as pc} from 'playcanvas'; import {SDK_VERSION as sdk, createLoop} from 'studyverse/sdk';",
      "import {SDK_VERSION as sdk, createLoop} from 'studyverse/sdk'; import {AppBase as pc} from 'playcanvas';",
    ]) {
      const content=imports+' export function check(){return {pc,sdk};}';
      const compiled=compileMultiFileRuntime({
        framework:'vanilla',entryFile:'main.js',sourceCode:content,opaqueModuleIds:true,
        files:[{path:'main.js',content}],packageBundles:playcanvasMap
      });
      const load=new Function(buildGuestModuleLoaderScript(compiled.moduleFactories,'Missing module')+'\nreturn load;')();
      const checked=load(compiled.entryModuleId).check();
      const pc=load('__builtin:playcanvas'),sdk=load(UNIVERSAL_SDK_BUILTIN_ID);
      assert.equal(checked.pc,pc.AppBase);
      assert.equal(checked.sdk,sdk.SDK_VERSION);
      assert.equal(typeof pc.AppBase,'function');
      assert.equal('Application' in pc,false);
      assert.equal(sdk.bindGraphicsEngine,undefined);
      assert.equal(sdk.bindPlayCanvas,undefined);
      assert.equal(sdk.SDK_VERSION,'11.0.0');
    }

    const withAsset = buildSessionSandboxDocument({
      framework: 'vanilla', entryFile: 'main.js', sourceCode: '',
      files: [{ path: 'main.js', content: 'export function renderSession() {}' }],
      assetManifest: [{path:'simulation.wasm', mimeType:'application/wasm', byteLength:8}],
    }, 'tok-local-wasm');
    assert.ok(withAsset.includes("'wasm-unsafe-eval'"));

    const playcanvasAdventureDoc = buildAdventureSandboxDocument(
      {
        framework: 'vanilla',
        entryFile: 'src/main.js',
        sourceCode: '',
        files: [
          {
            path: 'src/main.js',
            content: `import {AppBase as PLAYCANVAS} from 'playcanvas';\nexport function renderAdventure(ctx) { ctx.container.textContent = String(Boolean(PLAYCANVAS)); }`,
          },
        ],
        packageBundles: playcanvasMap,
      },
      'tok-adv-playcanvas'
    );
    assert.equal(playcanvasAdventureDoc.includes('wasm-unsafe-eval'), false);

    const independentDoc = buildIndependentSandboxDocument(
      {
        framework: 'vanilla',
        entryFile: 'src/main.js',
        sourceCode: '',
        files: [
          {
            path: 'src/main.js',
            content: `import {AppBase as PLAYCANVAS} from 'playcanvas';\nexport function renderIndependent(ctx) { ctx.container.textContent = String(Boolean(PLAYCANVAS)); }`,
          },
        ],
        packageBundles: playcanvasMap,
      },
      'tok-ind-pc'
    );
    assert.equal(independentDoc.includes("'wasm-unsafe-eval'"), false);

    const stdMod: GameModuleRecord = {
      id: 'mod_std_pc',
      name: 'PlayCanvas Study',
      bundle_name: 'PlayCanvasStudy',
      description: 'desc',
      game_type: 'standard_study',
      framework: 'vanilla',
      supported_types: ['flashcard'],
      source_code: '',
      entry_file: 'src/main.js',
      files: [
        {
          path: 'src/main.js',
          content: `import {AppBase as PLAYCANVAS} from 'playcanvas';\nexport function renderGame(ctx) { void PLAYCANVAS; ctx.submit({ kind: 'flashcard', reviewed: true }); }`,
        },
      ],
      installed: true,
      is_builtin: false,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };
    const stdPrep = prepareStandardStudyRuntime({
      module: stdMod,
      item: {
        item_type: 'flashcard',
        content: { front: 'Front', back: 'Back' },
        answer_key: { grading_policy: 'completion' },
      },
      purpose: 'practice',
      packageBundles: playcanvasMap,
    });
    assert.equal(stdPrep.ok, true);
    if (stdPrep.ok && stdPrep.prepared.transport === 'source_html') {
      assert.equal(stdPrep.prepared.srcDoc.includes("'wasm-unsafe-eval'"), false);
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('P05: Per-package limitations, and optional Blob Worker CSP', () => {
  const packages = listRegisteredPackages();
  for (const pkg of packages) {
    assert.equal(Array.isArray(pkg.limitations) && pkg.limitations.length > 0, true, `${pkg.name} must record limitations`);
    assert.equal(
      pkg.workerSupport === 'none' || pkg.workerSupport === 'main_thread_only' || pkg.workerSupport === 'optional_blob',
      true
    );
    assert.equal(pkg.webgpuSupport === 'none' || pkg.webgpuSupport === 'conditional', true);
    assert.equal(Array.isArray(pkg.compressedTextureSupport), true);
  }

  // Blob Worker CSP detection and external/SharedWorker rejection
  const workerGraph = resolveModuleGraph({
    entryFile: 'src/main.js',
    files: [
      {
        path: 'src/main.js',
        content: `const blob = new Blob(['self.postMessage(1)'], { type: 'text/javascript' });\nconst w = new Worker(URL.createObjectURL(blob));\nexport function renderGame() { return w; }`,
      },
    ],
  });
  assert.equal(workerGraph.requiresWorkerBlob, true);
  assert.equal(buildSandboxCspPolicy({ allowWorkerBlob: workerGraph.requiresWorkerBlob }).includes('worker-src blob:;'), true);
  assert.equal(SANDBOX_CSP_POLICY.includes('worker-src'), false);

  const badWorkerGraph = resolveModuleGraph({
    entryFile: 'src/main.js',
    files: [
      {
        path: 'src/main.js',
        content: `const w = new Worker('./worker.js');\nconst sw = new SharedWorker('./shared.js');\nexport function renderGame() { return [w, sw]; }`,
      },
    ],
  });
  assert.equal(
    badWorkerGraph.diagnostics.some((d) => d.severity === 'error' && d.message.includes('External or relative Worker')),
    true
  );
  assert.equal(
    badWorkerGraph.diagnostics.some((d) => d.severity === 'error' && d.message.includes('SharedWorker')),
    true
  );
});

