import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { prepareStandardStudyRuntime } from '../prepareRuntime';
import { createRuntimeMessageSession } from '../runtimeMessageGate';
import { buildSessionSandboxDocument } from '../sessionSandboxDocument';
import { createSessionController } from '../sessionController';
import { buildAdventureSandboxDocument } from '../adventureSandboxDocument';
import { createAdventureController } from '../adventureController';
import { buildIndependentSandboxDocument } from '../independentSandboxDocument';
import { createIndependentController } from '../independentController';
import type { GameModuleRecord, StudyQueueItem } from '../../../types/study';
import { buildPreparedSessionRunnableApp } from '../sessionRunnableBuilder';
import { parseSessionRunnableApp } from '../sessionRunnableImport';
import { buildSavedAdventureRunnableApp } from '../adventureRunnableBuilder';
import { parseAdventureRunnableApp } from '../adventureRunnableImport';
import { buildSavedIndependentRunnableApp } from '../independentRunnableBuilder';
import { parseIndependentRunnableApp } from '../independentRunnableImport';
import { prepareCandidateAssetBytes } from '../assetPreflight';
import { prepareInlineSessionAssets, prepareSessionAssetCandidate } from '../sessionAssetPreparation';
import { SESSION_ASSET_LIMITS } from '../sessionAssetInspection.js';
import { prepareLocalEngineSource } from '../localEngineProject';
import { DRAFT_TEXTURE_LIMITS } from '../draftTextureAssets';
import { prepareNativeWebGlPreviewAssets, prepareSavedNativeWebGlAssets } from '../nativeWebGlPreview';
import { buildAssetRunnableAppHtml, validateRunnableTextureApp } from '../../runnableTextureApp';
import { LOCAL_PLAYCANVAS_PATH } from '../localPackageBundles';
import { isStandaloneGuestDocument, SANDBOX_DOCUMENT_PREFIX } from '../universal/sandboxBootstrap';

function makeStudyQueue(): StudyQueueItem[] {
  return [
    {
      queueKey: 'set1:item1',
      studySetId: 'set1',
      studySetTitle: 'Math Basics',
      moduleId: 'mod1',
      included: true,
      item: {
        id: 'item1',
        study_set_id: 'set1',
        position: 0,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        item_type: 'multiple_choice',
        data: {
          item_type: 'multiple_choice',
          content: {
            question: '2 + 2 = ?',
            options: [
              { id: 'a', text: '3' },
              { id: 'b', text: '4' },
              { id: 'c', text: '5' },
            ],
          },
          answer_key: { grading_policy: 'auto', evaluator: { strategy: 'single_choice', correct_choice_id: 'b' } },
        },
      },
    },
    {
      queueKey: 'set1:item2',
      studySetId: 'set1',
      studySetTitle: 'Math Basics',
      moduleId: 'mod1',
      included: true,
      item: {
        id: 'item2',
        study_set_id: 'set1',
        position: 1,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        item_type: 'multiple_choice',
        data: {
          item_type: 'multiple_choice',
          content: {
            question: '3 + 3 = ?',
            options: [
              { id: 'a', text: '5' },
              { id: 'b', text: '6' },
              { id: 'c', text: '7' },
            ],
          },
          answer_key: { grading_policy: 'auto', evaluator: { strategy: 'single_choice', correct_choice_id: 'b' } },
        },
      },
    },
  ];
}

test('P09.01: Standard Study uses shared SDK, scoped assets, CSP, unhandledrejection capture, and validates single-item grading', () => {
  const stdModule: GameModuleRecord = {
    id: 'mod_std_p09',
    name: 'Standard P09',
    bundle_name: 'StandardP09',
    description: 'Standard integration test',
    game_type: 'standard_study',
    framework: 'vanilla',
    supported_types: ['multiple_choice'],
    source_code: '',
    entry_file: 'src/main.js',
    files: [
      {
        path: 'src/main.js',
        content: `
          import { createLifecycle, createLoop, detectCapabilities, attachContextLossHandler } from 'studyverse/sdk';
          export function renderGame(ctx) {
            const life = createLifecycle();
            const caps = detectCapabilities();
            const loop = createLoop(() => {});
            const ctxLoss = attachContextLossHandler(ctx.container, { onLost() {} });
            void [caps, loop, ctxLoss];
            ctx.submit({ kind: 'single_choice', choiceId: 'b' });
            return () => life.dispose();
          }
        `,
      },
    ],
    installed: true,
    is_builtin: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };

  const item = makeStudyQueue()[0].item.data;
  const prep = prepareStandardStudyRuntime({
    module: stdModule,
    item,
    purpose: 'practice',
    allowExitToStandard: true,
    assetManifest: [{ path: 'assets/sprite.png', mimeType: 'image/png', byteLength: 64 }],
  });

  assert.equal(prep.ok, true);
  if (!prep.ok || prep.prepared.transport !== 'source_html') return;
  const doc = prep.prepared.srcDoc;
  assert.equal(doc.includes("default-src 'none'"), true);
  assert.equal(doc.includes("connect-src 'none'"), true);
  assert.equal(doc.includes('__builtin:studyverse/sdk'), true);
  assert.equal(doc.includes('StudyVerseAssets'), true);
  assert.equal(doc.includes('unhandledrejection'), true);
  assert.equal(doc.includes('__createTrackedWorker'), true);
  assert.equal(doc.includes('correct_choice_id'), false); // answer key stripped from guest

  const fakeWin = {};
  const session = createRuntimeMessageSession({
    context: prep.prepared.context,
    item,
    initialPhase: 'active',
  });
  const badOrigin = session.handleMessage({
    source: fakeWin,
    expectedSource: fakeWin,
    origin: 'https://untrusted.example',
    data: { type: 'STUDYVERSE_SUBMIT', token: prep.prepared.context.token, answer: { kind: 'single_choice', choiceId: 'b' } },
  });
  assert.equal(badOrigin.accepted, false);

  const accepted = session.handleMessage({
    source: fakeWin,
    expectedSource: fakeWin,
    origin: 'null',
    data: { type: 'STUDYVERSE_SUBMIT', token: prep.prepared.context.token, answer: { kind: 'single_choice', choiceId: 'b' } },
  });
  assert.equal(accepted.accepted, true);
  if (accepted.accepted && accepted.kind === 'submit') {
    assert.deepEqual(accepted.answer, { kind: 'single_choice', choiceId: 'b' });
  }
  const dup = session.handleMessage({
    source: fakeWin,
    expectedSource: fakeWin,
    origin: 'null',
    data: { type: 'STUDYVERSE_SUBMIT', token: prep.prepared.context.token, answer: { kind: 'single_choice', choiceId: 'a' } },
  });
  assert.equal(dup.accepted, false);
});

test('P09.02 & P09.03: Study Session preserves token slot, revision gating, and terminal Boss Arena defeat review lock', () => {
  const sessionDoc = buildSessionSandboxDocument(
    {
      framework: 'vanilla',
      entryFile: 'src/main.js',
      sourceCode: '',
      files: [
        {
          path: 'src/main.js',
          content: `
            import { createResourceTracker } from 'studyverse/sdk';
            export function renderSession(ctx) {
              const tracker = createResourceTracker();
              return () => tracker.disposeAll();
            }
          `,
        },
      ],
      assetManifest: [{ path: 'models/boss.glb', mimeType: 'model/gltf-binary', byteLength: 128 }],
    },
    'tok-sess-1',
    true
  );

  // Exact standalone runnable contract token/version pattern preserved
  assert.equal(sessionDoc.includes('const token="tok-sess-1",version=1'), true);
  assert.equal(sessionDoc.includes('__builtin:studyverse/sdk'), true);
  assert.equal(sessionDoc.includes('StudyVerseAssets'), true);
  assert.equal(sessionDoc.includes('__createTrackedWorker'), true);

  // Existing Vanilla WebGL2 / native session game without studyverse/sdk still builds without changes
  const vanillaSessionDoc = buildSessionSandboxDocument(
    {
      framework: 'vanilla',
      entryFile: 'src/main.js',
      sourceCode: '',
      files: [
        {
          path: 'src/main.js',
          content: `export function renderSession(ctx) { const canvas = document.createElement('canvas'); ctx.container.appendChild(canvas); return () => {}; }`,
        },
      ],
    },
    'tok-sess-vanilla'
  );
  assert.equal(vanillaSessionDoc.includes('const token="tok-sess-vanilla",version=1'), true);

  // Continuous encounter defeat lock preserves Boss Arena behavior
  let now = 1000;
  const ctrl = createSessionController({
    queue: makeStudyQueue(),
    supportedTypes: ['multiple_choice'],
    moduleName: 'Boss Arena',
    token: 'tok-boss',
    checkMode: 'after_answering',
    encounterMode: 'completion',
    now: () => now,
  });
  const fakeWin = {};

  // Answer Q1 correctly (rev 0 -> rev 1)
  const submit1 = ctrl.handleMessage({
    source: fakeWin,
    expectedSource: fakeWin,
    data: {
      version: 1,
      type: 'STUDYVERSE_SESSION_SUBMIT',
      token: 'tok-boss',
      revision: 0,
      answer: { kind: 'single_choice', choiceId: 'b' },
    },
  });
  assert.equal(submit1.accepted, true);

  // Pause works while active
  assert.equal(ctrl.setPaused(true), true);
  assert.equal(ctrl.getState().encounter?.paused, true);

  // Terminal defeat review crosses even paused encounter, setting defeatPending and locking further actions
  const defeatDecision = ctrl.handleMessage({
    source: fakeWin,
    expectedSource: fakeWin,
    data: {
      version: 1,
      type: 'STUDYVERSE_SESSION_REQUEST_DEFEAT_REVIEW',
      token: 'tok-boss',
      revision: 1,
    },
  });
  assert.equal(defeatDecision.accepted, true);
  if (defeatDecision.accepted) {
    assert.equal(defeatDecision.kind, 'defeat_requested');
    assert.equal(defeatDecision.state.encounter?.defeatPending, true);
    assert.equal(defeatDecision.state.encounter?.canAdvance, false);
  }

  // No resume, cancel, exit, or further submission allowed once defeatPending is set
  assert.equal(ctrl.setPaused(false), false);
  const afterDefeatNext = ctrl.handleMessage({
    source: fakeWin,
    expectedSource: fakeWin,
    data: {
      version: 1,
      type: 'STUDYVERSE_SESSION_NEXT',
      token: 'tok-boss',
      revision: 2,
    },
  });
  assert.equal(afterDefeatNext.accepted, false);
  if (!afterDefeatNext.accepted) assert.equal(afterDefeatNext.reason, 'inactive');

  const completion = ctrl.finish('defeat');
  assert.ok(completion);
  assert.equal(completion.reason, 'defeat');
  assert.equal(completion.recordable.length, 1);
  assert.equal(completion.recordable[0].result.isCorrect, true);
});

test('P09.04 & P09.05: Study Adventure and Independent sandboxes preserve token slots, save/study isolation, and shared SDK', () => {
  const advDoc = buildAdventureSandboxDocument(
    {
      framework: 'vanilla',
      entryFile: 'src/main.js',
      sourceCode: '',
      files: [
        {
          path: 'src/main.js',
          content: `import { onPerformanceProfileChange } from 'studyverse/sdk'; export function renderAdventure(ctx) { return onPerformanceProfileChange(() => {}); }`,
        },
      ],
      assetManifest: [{ path: 'assets/world.json', mimeType: 'application/json', byteLength: 32 }],
    },
    'tok-adv-9'
  );
  assert.equal(advDoc.includes('const token = "tok-adv-9", version = 1'), true);
  assert.equal(advDoc.includes('__builtin:studyverse/sdk'), true);
  assert.equal(advDoc.includes('StudyVerseAssets'), true);

  const advCtrl = createAdventureController({
    moduleId: 'adv_1',
    moduleName: 'Quest World',
    token: 'tok-adv-9',
    checkMode: 'after_answering',
    supportedTypes: ['multiple_choice'],
    stateVersion: 1,
    resumedFromSave: false,
    initialSavedState: null,
    initialSaveRevision: null,
    availableQueue: makeStudyQueue(),
  });
  assert.equal(advCtrl.markStarted(), true);
  const fakeWin = {};
  const openOutcome = advCtrl.requestHostActivity({ topicLabel: 'Bridge Gate' });
  assert.equal(openOutcome, 'opened');
  const act = advCtrl.getPublicState().activity;
  assert.ok(act);
  const ansRes = advCtrl.submitHostAnswer({ kind: 'single_choice', choiceId: 'b' });
  assert.equal(ansRes.ok, true);
  assert.equal(advCtrl.finishHostActivityToReview(), true);
  const snap = advCtrl.confirmFinishActivity();
  assert.ok(snap);
  assert.equal(snap.attempts[0].isCorrect, true);

  // Independent sandbox + save gating without study dependencies
  const indDoc = buildIndependentSandboxDocument(
    {
      framework: 'vanilla',
      entryFile: 'src/main.js',
      sourceCode: '',
      files: [
        {
          path: 'src/main.js',
          content: `import { createObjectPool } from 'studyverse/sdk'; export function renderIndependent(ctx) { void createObjectPool(() => ({})); return () => {}; }`,
        },
      ],
    },
    'tok-ind-9'
  );
  assert.equal(indDoc.includes('const token = "tok-ind-9", version = 1'), true);
  assert.equal(indDoc.includes('__builtin:studyverse/sdk'), true);
  assert.equal(indDoc.includes('StudyVerseAssets'), true);

  const indNoSave = createIndependentController({
    moduleId: 'ind_1',
    moduleName: 'Arcade',
    token: 'tok-ind-9',
    stateVersion: 1,
    allowSave: false,
    resumedFromSave: false,
    initialSavedState: null,
    initialSaveRevision: null,
  });
  assert.equal(indNoSave.markStarted(), true);
  const deniedSave = indNoSave.handleMessage({
    source: fakeWin,
    expectedSource: fakeWin,
    origin: 'null',
    data: {
      version: 1,
      token: 'tok-ind-9',
      type: 'STUDYVERSE_INDEPENDENT_SAVE_CHECKPOINT',
      requestId: 1,
      state: { score: 42 },
    },
  });
  assert.equal(deniedSave.accepted, false);
  if (!deniedSave.accepted) assert.equal(deniedSave.reason, 'capability_denied');
});

test('P09.06: standalone host runtime modules remain strictly decoupled from database and persistence layers', () => {
  const hostFiles = [
    'src/engine/runtime/universal/universalSdkContract.ts',
    'src/engine/runtime/universal/resourceBudget.ts',
    'src/engine/runtime/universal/sandboxBootstrap.ts',
    'src/engine/runtime/runtimeMessageGate.ts',
    'src/engine/runtime/assets/scopedAssetBroker.ts',
    'src/engine/runtime/sessionSandboxDocument.ts',
    'src/engine/runtime/preparedSessionSandbox.ts',
    'src/engine/runtime/adventureSandboxDocument.ts',
    'src/engine/runtime/preparedAdventureSandbox.ts',
    'src/engine/runtime/independentSandboxDocument.ts',
    'src/engine/runtime/preparedIndependentSandbox.ts',
  ];

  for (const rel of hostFiles) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    assert.equal(
      /sqliteDatabase|contentStore|indexedDB|opfsAssetStorage/i.test(src),
      false,
      `${rel} must remain decoupled from persistence modules`
    );
  }
});

test('session clock reads and cached aggregates preserve mastery transitions and detached snapshots',()=>{
  const queue=makeStudyQueue();let now=0;
  const source={};
  const controller=createSessionController({queue,supportedTypes:['multiple_choice'],moduleName:'Performance test',token:'perf',now:()=>now,checkMode:'after_answering',encounterMode:'mastery',timerSeconds:60});
  const send=(type:string,answer?:unknown)=>controller.handleMessage({source,expectedSource:source,data:{version:1,token:'perf',revision:controller.getState().revision,type,...(answer===undefined?{}:{answer})}});
  assert.equal(controller.getRemainingSeconds(),60);now=1250;assert.equal(controller.getRemainingSeconds(),59);
  assert(send('STUDYVERSE_SESSION_SUBMIT',{kind:'single_choice',choiceId:'a'}).accepted);
  assert.equal(controller.getState().answeredCount,1);assert.equal(controller.getState().encounter?.pending,1);
  const snap=controller.exportSnapshot();snap.queue[0].studySetTitle='changed';delete snap.answers[queue[0].queueKey];
  assert.equal(controller.exportSnapshot().queue[0].studySetTitle,queue[0].studySetTitle);
  assert.equal(controller.getState().answeredCount,1);
  assert(send('STUDYVERSE_SESSION_NEXT').accepted);
  assert(send('STUDYVERSE_SESSION_SUBMIT',{kind:'single_choice',choiceId:'b'}).accepted);
  assert.equal(controller.getState().encounter?.mastered,1);
  assert(send('STUDYVERSE_SESSION_NEXT').accepted);
  assert.equal(controller.getState().encounter?.pass,2);
  assert(send('STUDYVERSE_SESSION_SUBMIT',{kind:'single_choice',choiceId:'b'}).accepted);
  assert.equal(controller.getState().encounter?.pending,0);
  assert.equal(controller.getState().encounter?.mastered,2);
  assert.equal(controller.getState().encounter?.eligible,true);
  assert.equal(controller.getState().encounter?.perfect,false);
  assert(controller.setPaused(true));assert.equal(controller.getState().encounter?.paused,true);
  now=61000;assert.equal(controller.getRemainingSeconds(),0);assert.equal(controller.expireIfDue()?.reason,'timeout');
  const untimed=createSessionController({queue,supportedTypes:['multiple_choice'],moduleName:'Untimed',token:'u',now:()=>now,checkMode:'review_at_end'});
  assert.equal(untimed.getRemainingSeconds(),null);
});

test('checkpoint worker state measurement preserves exact JSON UTF-8 metadata bounds',async()=>{
  const {measureCheckpointStateSync,checkpointBytesWithStateSize}=await import('../../../persistence/sessionCheckpointSize');
  for(const state of [{queue:[{title:'漢字 😀',answer:'\\"'}],results:{}},{array:[null,1,true],ignored:undefined},null]){
    const row={key:'owner::session_study::run',schemaVersion:1,revision:123,updatedAt:Date.now(),state};
    assert.equal(checkpointBytesWithStateSize(row,measureCheckpointStateSync(state)),new TextEncoder().encode(JSON.stringify(row)).byteLength);
  }
});

test('session recovery queue sidecar round trips and rejects missing or mismatched references',async()=>{
  const {splitSessionQueues,restoreSessionQueues,sessionQueueKey}=await import('../../../persistence/sessionRecoveryQueues');
  const state={round:1,config:{queue:makeStudyQueue(),shuffle:true},controllerSnapshot:{queue:makeStudyQueue().reverse(),answers:{'set1:item1':{kind:'single_choice',choiceId:'b'}}},savedToLedger:false};
  const key='owner::session_study::run',split=splitSessionQueues(state)!;
  assert(!Object.hasOwn(split.state.config as object,'queue'));assert(!Object.hasOwn(split.state.controllerSnapshot as object,'queue'));
  const sidecar={key:sessionQueueKey(key),checkpointKey:key,ref:'revision-1',...split.queues};
  assert.deepEqual(restoreSessionQueues(split.state,sidecar,key,'revision-1'),state);
  assert.throws(()=>restoreSessionQueues(split.state,null,key,'revision-1'));
  assert.throws(()=>restoreSessionQueues(split.state,sidecar,key,'revision-2'));
  assert.throws(()=>restoreSessionQueues(split.state,sidecar,'other','revision-1'));
});

test('trusted recovery snapshots reuse only immutable queues, ordinary exports remain detached',async()=>{
  const controller=createSessionController({queue:makeStudyQueue(),supportedTypes:['multiple_choice'],moduleName:'Recovery test',token:'recovery',now:()=>0,checkMode:'after_answering'});
  const a=controller.exportSnapshot(true),b=controller.exportSnapshot(true),normal=controller.exportSnapshot();
  assert.equal(a.queue,b.queue);assert(Object.isFrozen(a.queue));assert(Object.isFrozen(a.queue[0].item.data));
  normal.queue[0].studySetTitle='changed';assert.notEqual(a.queue[0].studySetTitle,'changed');assert.notEqual(a.answers,b.answers);
});

test('Standalone PlayCanvas exports round-trip bundled guests and inline texture metadata across categories',async t=>{
  const mib=1024**2;
  const hosts:Record<string,string>={
    '/assets/studyverse-session-host-v1.js':'StudyVerseSessionStandalone',
    '/assets/studyverse-independent-host-v1.js':'StudyVerseIndependentStandalone',
    '/assets/studyverse-adventure-host-v1.js':'StudyVerseAdventureStandalone',
  };
  t.mock.method(globalThis,'fetch',async (url:string)=>{
    if (url===LOCAL_PLAYCANVAS_PATH)
      return new Response('/*'+'x'.repeat(2*mib)+'*/var StudyVersePlayCanvasModule={};');
    assert.ok(Object.hasOwn(hosts,url));
    return new Response('/* test host */var '+hosts[url]+'={};');
  });
  const project=(game_type:GameModuleRecord['game_type'],name:string):GameModuleRecord=>{
    const source_code="import * as pc from 'playcanvas';\nexport function render"+name+"(ctx){ctx.container.textContent=String(!!pc.Entity);}";
    return {id:'sample',game_type,framework:'vanilla',name,bundle_name:null,description:'',
      supported_types:game_type==='independent'?[]:['multiple_choice'],is_builtin:false,installed:false,
      files:[{path:'main.js',content:source_code}],entry_file:'main.js',source_code,created_at:'',updated_at:''};
  };
  const session=project('study_session','Session');
  const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
  const assets=await prepareCandidateAssetBytes([{path:'tile.png',bytes}],['main.js'],SESSION_ASSET_LIMITS.assets);
  const source={framework:session.framework,name:session.name,supportedTypes:session.supported_types,
    files:session.files,sourceCode:session.source_code,entryFile:session.entry_file};
  const decoder=async()=>({width:1,height:1});
  const candidate=await prepareSessionAssetCandidate(session,assets,'revision',decoder);
  const inline=prepareInlineSessionAssets(candidate.entries);
  assert.deepEqual(inline.assetManifest,[{
    path:'tile.png',mimeType:'image/png',byteLength:bytes.length,width:1,height:1
  }]);
  assert.equal(inline.assets[0].dataBase64,bytes.toString('base64'));
  const plain=parseSessionRunnableApp(await buildPreparedSessionRunnableApp(source));
  const embedded=parseSessionRunnableApp(await buildPreparedSessionRunnableApp({...source,assets,decoder}));
  assert.equal(embedded.assets?.[0].dataBase64,bytes.toString('base64'));
  assert.match(embedded.guestDocument,/loadTexture: __loadTexture/);
  assert.doesNotMatch(embedded.guestDocument,/getImageUrl:|getGlbBytes:|__installInlineLegacyAssets/);
  assert.match(embedded.guestDocument,/"width":1,"height":1/);
  assert.ok(!embedded.guestDocument.includes(bytes.toString('base64')));
  const adventure=parseAdventureRunnableApp(await buildSavedAdventureRunnableApp(project('study_adventure','Adventure')));
  const independent=parseIndependentRunnableApp(await buildSavedIndependentRunnableApp(project('independent','Independent')));
  for (const {guestDocument:guest} of [plain,embedded,adventure,independent]){
    assert.ok(guest.length>2*mib && isStandaloneGuestDocument(guest));
    assert.ok(!isStandaloneGuestDocument(guest.replace(SANDBOX_DOCUMENT_PREFIX,'<html>')));
    assert.ok(!isStandaloneGuestDocument(guest.replace('studyverse-engine','other')));
    assert.ok(!isStandaloneGuestDocument(guest.replace('"__builtin:playcanvas":function','"unknown":function')));
  }
  const end='</script></body></html>';
  assert.ok(!isStandaloneGuestDocument(SANDBOX_DOCUMENT_PREFIX+'é'.repeat(mib)+end));
  assert.ok(!isStandaloneGuestDocument(plain.guestDocument.slice(0,-end.length)+'é'.repeat(5*mib)+end));
});

test('Standard Study shares scoped PNGs in Live Test, saved practice and PlayCanvas HTML',async t=>{
  t.mock.method(globalThis,'fetch',async(url:string)=>{
    assert.equal(url,LOCAL_PLAYCANVAS_PATH);
    return new Response('/*'+'x'.repeat(2*1024**2)+'*/var StudyVersePlayCanvasModule={};');
  });
  const sourceCode="import * as pc from 'playcanvas';\nexport function renderGame(ctx){ctx.container.textContent=typeof pc.Entity;}";
  const files=[{path:'main.js',content:sourceCode}];
  const module:GameModuleRecord={id:'standard-demo',game_type:'standard_study',framework:'vanilla',
    name:'Standard',description:'',bundle_name:null,is_builtin:false,installed:true,created_at:'',updated_at:'',
    supported_types:['multiple_choice'],source_code:sourceCode,entry_file:'main.js',files};
  const source={framework:'vanilla' as const,name:module.name,supportedType:'multiple_choice' as const,entryFile:'main.js',sourceCode,files};
  const bundles=await prepareLocalEngineSource(source);
  const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const assets=await prepareCandidateAssetBytes([{path:'tile.png',bytes:Buffer.from(png,'base64')}],['main.js'],DRAFT_TEXTURE_LIMITS.assets);
  const decoder=async()=>({width:1,height:1});
  const preview=await prepareNativeWebGlPreviewAssets(module,assets,DRAFT_TEXTURE_LIMITS,decoder);
  const saved=await prepareSavedNativeWebGlAssets(module,assets,DRAFT_TEXTURE_LIMITS,decoder);
  assert.ok(Object.isFrozen(saved.entries[0]) && Object.isFrozen(saved.manifest[0]));
  const options={module,item:makeStudyQueue()[0].item.data,...bundles};
  assert.equal(prepareStandardStudyRuntime({...options,purpose:'practice',nativeWebGlPreview:preview}).ok,false);
  assert.equal(prepareStandardStudyRuntime({...options,module:{...module,id:'other'},purpose:'preview',nativeWebGlPreview:saved}).ok,false);
  function check(doc:string){
    assert.ok(doc.length>2*1024**2);
    assert.equal(doc.split(png).length,2);
    assert.match(doc,/loadTexture: __loadTexture/);
    assert.match(doc,/"width":1,"height":1/);
    assert.doesNotMatch(doc,/data:image\/png;base64,iVBOR/);
    assert.ok(doc.indexOf('Content-Security-Policy')<doc.indexOf('<script'));
  }
  for (const purpose of ['preview','practice'] as const) {
    const result=prepareStandardStudyRuntime({...options,purpose,nativeWebGlPreview:purpose==='preview'?preview:saved});
    assert.ok(result.ok && result.prepared.transport==='source_html');
    check(result.prepared.srcDoc);
  }
  const html=await buildAssetRunnableAppHtml({...source,...bundles},assets,decoder);
  check(html);
  await validateRunnableTextureApp(html,decoder);
  for (const bad of [html.replace('studyverse-engine','other'),html.replace('Content-Security-Policy','other'),
    html.replace(png,'AAAA'),html+'<!--STUDYVERSE_PNG_ASSETS_END-->',html+'é'.repeat(5*1024**2)])
    await assert.rejects(validateRunnableTextureApp(bad,decoder));
  const simple='export function renderGame(ctx){ctx.container.textContent="Ready";}';
  const plain=await buildAssetRunnableAppHtml({...source,sourceCode:simple,files:[{path:'main.js',content:simple}]},assets,decoder);
  await validateRunnableTextureApp(plain,decoder);
  await assert.rejects(validateRunnableTextureApp(plain+'é'.repeat(1024**2),decoder),/2 MiB/);
});
