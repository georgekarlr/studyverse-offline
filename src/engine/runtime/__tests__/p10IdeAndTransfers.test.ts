import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SessionItemSupport } from '../../../components/ide/StudyItemSupportPicker';
import { GameSetupSteps } from '../../../components/ide/GameSetupSteps';
import { getItemTypeLabel } from '../../studyItemLabels';
import { createSessionSampleQueue, validateSessionSupportedTypes } from '../sessionAuthoring';
import { CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS } from '../sessionCompatibility';
import { GameModuleLibrary } from '../../../components/ide/GameModuleLibrary';
import { createPackageDependencyLock, resolveModuleGraph, transformUniversalModuleSource } from '../universal/moduleGraphResolver';
import { LOCAL_PLAYCANVAS_VERSION } from '../localPackageBundles';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { extractFilesFromTarGz } from '../../../../server/tarParser';
import { pushInput } from '../../../../server/githubPush';
import { reviewGithubPullEntries } from '../../githubPullReview';
import {
  buildEditableModuleJsonPayload,
  parseEditableModuleJsonImport,
  prepareGithubFolderImport,
  prepareGithubImportedAssets,
  saveCategorySourceModule,
  verifyProjectDependencyLock,
} from '../../sharedIdeTransfers';
import { STANDARD_STUDY_IDE_POLICY, SESSION_STUDY_IDE_POLICY } from '../../gameIdePolicy';
import { ACTIVE_STUDY_ITEM_TYPES, type GameModuleRecord } from '../../../types/study';
import { parseSidebarPreference, toggleSidebarVisibility } from '../../../components/ui/navigationState';
import { adventureGameLaunchEligibility } from '../adventureEligibility';
import { independentGameLaunchEligibility } from '../independentEligibility';
import { MemoryPersistenceBackend, OfflineSqliteDatabase } from '../../../persistence/sqliteDatabase';
import { MemoryContentObjectBackend } from '../../../persistence/projectContent/contentStore';
import { StudyRepository } from '../../../persistence/repository';

test('Local library cards render without reading or compiling game source',()=>{
  const module:GameModuleRecord={
    id:'local-game',name:'Skyline',description:'',game_type:'standard_study',framework:'vanilla',
    installed:true,is_builtin:false,supported_types:['flashcard'],bundle_name:null,created_at:'',updated_at:'',
    entry_file:'main.js',files:[{path:'main.js',get content():string {throw Error('Read a project file');}}],
    get source_code():string {throw Error('Read game source');},
  };
  const noop=()=>{};
  const cards=renderToStaticMarkup(createElement(GameModuleLibrary,{
    policy:STANDARD_STUDY_IDE_POLICY,modules:[module],customModulesCount:1,
    onToggleInstall:noop,onEditInIde:noop,onRequestDelete:noop,onStartNewGame:noop,
  }));
  assert.match(cards,/Skyline/);
});

const MINIMAL_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
  0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54,
  0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4,
  0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

function buildTarGz(entries: Array<{ path: string; content: string | Uint8Array }>): Uint8Array {
  const blocks: Uint8Array[] = [];
  for (const entry of entries) {
    const data = typeof entry.content === 'string' ? new TextEncoder().encode(entry.content) : entry.content;
    const header = new Uint8Array(512);
    const nameBytes = new TextEncoder().encode(`repo-main/${entry.path}`);
    header.set(nameBytes.subarray(0, 100), 0);
    header.set(new TextEncoder().encode('0000644\0'), 100);
    header.set(new TextEncoder().encode('0000000\0'), 108);
    header.set(new TextEncoder().encode('0000000\0'), 116);
    header.set(new TextEncoder().encode(`${data.byteLength.toString(8).padStart(11, '0')}\0`), 124);
    header.set(new TextEncoder().encode('00000000000\0'), 136);
    for (let i = 148; i < 156; i++) header[i] = 0x20;
    header[156] = 0x30; // '0' regular file
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += header[i];
    header.set(new TextEncoder().encode(`${sum.toString(8).padStart(6, '0')}\0 `), 148);
    blocks.push(header);
    if (data.byteLength > 0) {
      const padded = new Uint8Array(Math.ceil(data.byteLength / 512) * 512);
      padded.set(data, 0);
      blocks.push(padded);
    }
  }
  blocks.push(new Uint8Array(1024));
  const total = blocks.reduce((n, b) => n + b.byteLength, 0);
  const tar = new Uint8Array(total);
  let off = 0;
  for (const b of blocks) {
    tar.set(b, off);
    off += b.byteLength;
  }
  return gzipSync(tar);
}

test('P10.01/P10.03: GitHub tar parser ignores .jsx while keeping allowed source files, and GitHub pull/asset prep validates binaries & LFS pointers', async () => {
  const tgz = buildTarGz([
    { path: 'src/main.js', content: "export function renderGame() {}\n" },
    { path: 'src/legacy.jsx', content: "export default function App() { return <div/>; }\n" },
    { path: 'styles/app.css', content: "body { color: #fff; }\n" },
  ]);
  const extracted = extractFilesFromTarGz(tgz);
  assert.deepEqual(
    extracted.map((f) => f.path).sort(),
    ['src/main.js', 'styles/app.css'],
  );

  // Pull review detects resource changes by SHA-256 and source changes
  const pullDiff = await reviewGithubPullEntries({
    localFiles: [{ path: 'src/main.js', content: 'old' }],
    incomingFiles: [{ path: 'src/main.js', content: 'new' }],
    localAssets: [{ path: 'assets/tex.png', sha256: 'a'.repeat(64) }],
    incomingAssets: [
      { path: 'assets/tex.png', bytes: MINIMAL_PNG },
      { path: 'shaders/fx.glsl', bytes: new TextEncoder().encode('void main(){}') },
    ],
  });
  assert.equal(pullDiff.some((c) => c.path === 'src/main.js' && c.kind === 'changed' && !c.resource), true);
  assert.equal(pullDiff.some((c) => c.path === 'assets/tex.png' && c.kind === 'changed' && c.resource), true);
  assert.equal(pullDiff.some((c) => c.path === 'shaders/fx.glsl' && c.kind === 'added' && c.resource), true);

  // Corrupt/LFS pointer PNG bytes rejected by asset preflight and GitHub push input validator
  const lfsText =
    'version https://git-lfs.github.com/spec/v1\noid sha256:' + '0'.repeat(64) + '\nsize 4096\n';
  const lfsBytes = new TextEncoder().encode(lfsText);
  await assert.rejects(
    () =>
      prepareGithubImportedAssets(
        [{ path: 'assets/sprite.png', bytes: lfsBytes }],
        ['src/main.js'],
        false,
      ),
    /Invalid PNG/i,
  );
  assert.throws(
    () =>
      pushInput({
        repo: 'owner/game',
        branch: 'main',
        message: 'Attempt LFS upload',
        files: [{ path: 'src/main.js', content: 'export {}' }],
        assets: [{ path: 'assets/sprite.png', contentBase64: Buffer.from(lfsBytes).toString('base64') }],
      }),
    /Git LFS pointer/i,
  );
  assert.throws(
    () =>
      pushInput({
        repo: 'owner/game',
        branch: 'main',
        message: 'Attempt JSX upload',
        files: [{ path: 'src/App.jsx', content: 'export default () => null' }],
      }),
    /unsupported source paths/i,
  );
});

test('P10.04/P11.01: dependency_lock embeds cleanly in editable module JSON and rejects tampered files or mismatched lock hashes', () => {
  const payload = buildEditableModuleJsonPayload({
    policyId: 'standard_study',
    name: 'PlayCanvas Lock Game',
    bundleName: 'PlayCanvasLock',
    description: 'Uses PlayCanvas package',
    framework: 'vanilla',
    supportedTypes: ['multiple_choice'],
    entryFile: 'src/main.js',
    files: [
      {
        path: 'src/main.js',
        content: "import {AppBase as PLAYCANVAS} from 'playcanvas';\nexport function renderGame() { return !!PLAYCANVAS; }\n",
      },
    ],
    sourceCode: "import {AppBase as PLAYCANVAS} from 'playcanvas';\nexport function renderGame() { return !!PLAYCANVAS; }\n",
  });

  assert.ok(payload.dependency_lock);
  assert.equal(payload.dependency_lock.packages.some((p) => p.name === 'playcanvas'), true);

  const verified = verifyProjectDependencyLock(payload.dependency_lock, {
    framework: 'vanilla',
    entryFile: 'src/main.js',
    files: payload.files,
  });
  assert.equal(verified.lockHash, payload.dependency_lock.lockHash);

  const decoded = parseEditableModuleJsonImport(JSON.stringify(payload), STANDARD_STUDY_IDE_POLICY);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.equal(decoded.parsed.dependencyLock?.lockHash, payload.dependency_lock.lockHash);
  }

  // Tamper source file without updating lockHash -> reject
  const tampered = {
    ...payload,
    files: [
      {
        path: 'src/main.js',
        content: "import {SDK_VERSION as SDK} from 'studyverse/sdk';\nexport function renderGame() { return !!SDK; }\n",
      },
    ],
  };
  const rejected = parseEditableModuleJsonImport(JSON.stringify(tampered), STANDARD_STUDY_IDE_POLICY);
  assert.equal(rejected.ok, false);
  if (!rejected.ok) {
    assert.match(rejected.error, /dependency lock/i);
  }
});

test('P10.05/P10.06: CAS universal assets allow Adventure and Independent launch eligibility while legacy asset checks remain strict', async () => {
  const sqlite = await OfflineSqliteDatabase.open({ backend: new MemoryPersistenceBackend() });
  const contentStore = new MemoryContentObjectBackend();
  const repo = new StudyRepository(sqlite, contentStore);

  const advSaved = await repo.saveEditableProjectWithUniversalAssets(
    {
      name: 'Universal Adv Launchable',
      description: 'Adventure with CAS assets',
      game_type: 'study_adventure',
      framework: 'vanilla',
      supported_types: ['flashcard'],
      installed: false,
      source_code: 'export function mountAdventure(){return{dispose(){}}}',
      entry_file: 'src/main.js',
      files: [{ path: 'src/main.js', content: 'export function mountAdventure(){return{dispose(){}}}' }],
      state_version: 2,
    },
    {
      expected: null,
      inputs: [{ path: 'assets/tile.png', bytes: MINIMAL_PNG }],
    },
  );
  const advTok = repo.getProjectAssetSaveToken(advSaved.module.id);
  assert.ok(advTok?.universalRevision);
  const advInstalled = await repo.setAdventureProjectInstalled(advTok, true);

  assert.equal(repo.listAssetBearingModuleIds().includes(advInstalled.id), true);
  assert.equal(repo.listLegacyAssetBearingModuleIds().includes(advInstalled.id), false);

  const advElig = adventureGameLaunchEligibility(
    advInstalled,
    null,
    repo.listLegacyAssetBearingModuleIds(),
  );
  assert.equal(advElig.ok, true);

  const indSaved = await repo.saveEditableProjectWithUniversalAssets(
    {
      name: 'Universal Ind Launchable',
      description: 'Independent with CAS audio/image',
      game_type: 'independent',
      framework: 'vanilla',
      supported_types: [],
      installed: false,
      source_code: 'export function mountIndependentGame(){return{dispose(){}}}',
      entry_file: 'src/main.js',
      files: [{ path: 'src/main.js', content: 'export function mountIndependentGame(){return{dispose(){}}}' }],
      state_version: 1,
    },
    {
      expected: null,
      inputs: [{ path: 'shaders/glow.glsl', bytes: new TextEncoder().encode('void main(){}') }],
    },
  );
  const indTok = repo.getProjectAssetSaveToken(indSaved.module.id);
  assert.ok(indTok?.universalRevision);
  const indInstalled = await repo.setIndependentProjectInstalled(indTok, true);

  const indElig = independentGameLaunchEligibility(
    indInstalled,
    null,
    repo.listLegacyAssetBearingModuleIds(),
  );
  assert.equal(indElig.ok, true);

  // Save/install conflict protection: stale token rejects and preserves existing installed state
  await assert.rejects(
    () => repo.setAdventureProjectInstalled(advTok, false),
    /changed|conflict/i,
  );
  assert.equal(repo.getSavedAdventureProject(advInstalled.id)?.installed, true);
});

test('Session editors include every item type and only Standard offers a type picker', () => {
  const policy = SESSION_STUDY_IDE_POLICY;
  assert.equal(policy.wizardMode, 'all_item_types');
  assert.deepEqual(policy.defaultSupportedTypes, ACTIVE_STUDY_ITEM_TYPES);
  const summary = renderToStaticMarkup(createElement(SessionItemSupport));
  for (const type of ACTIVE_STUDY_ITEM_TYPES) assert.ok(summary.includes(getItemTypeLabel(type)));
  assert.doesNotMatch(summary, /button|checkbox|aria-pressed/);
  const noop = () => {};
  const setup = (policy: typeof SESSION_STUDY_IDE_POLICY) => renderToStaticMarkup(
    createElement(GameSetupSteps, {
      policy, ideStep: 'types', framework: 'vanilla', editingId: undefined,
      editableSourceModules: [], onStartNewGame: noop, onLoadModule: noop,
      onImportModuleJson: noop, onSelectSupportedType: noop, onProceedToCode: noop,
    })
  );
  assert.equal(setup(policy), '');
  assert.match(setup(STANDARD_STUDY_IDE_POLICY), /Select Study Item Type/);
  assert.deepEqual(STANDARD_STUDY_IDE_POLICY.validateSupportedTypes(['ordering']), ['ordering']);
  assert.throws(() => STANDARD_STUDY_IDE_POLICY.validateSupportedTypes(['ordering', 'flashcard']));
});

test('Opening partial Session source expands its draft and sample queue without rewriting saved capabilities', () => {
  const policy = SESSION_STUDY_IDE_POLICY;
  const mod = { name: 'Practice', supported_types: ['matching' as const] };
  const draft = policy.inspectStoredModuleForEditing(mod);
  assert.ok(draft.warningMessage);
  assert.deepEqual(draft.supportedTypes, ACTIVE_STUDY_ITEM_TYPES);
  assert.deepEqual(policy.validateSupportedTypes(['matching']), ACTIVE_STUDY_ITEM_TYPES);
  assert.deepEqual(createSessionSampleQueue(draft.supportedTypes).map(i => i.item.item_type), ACTIVE_STUDY_ITEM_TYPES);
  assert.deepEqual(validateSessionSupportedTypes(mod.supported_types), ['matching']);
  assert.throws(() => policy.validateSupportedTypes(['retired']));
  assert.throws(() => policy.validateSupportedTypes(['matching', 'matching']));
});

test('Session JSON and GitHub imports cannot narrow item support, even when metadata is missing', () => {
  const policy = SESSION_STUDY_IDE_POLICY;
  const starter = policy.buildStarterProject('vanilla', ['ordering']);
  const payload = buildEditableModuleJsonPayload({
    policyId: policy.id, name: 'Practice', bundleName: '', description: '', framework: 'vanilla',
    ...starter, sourceCode: starter.files.find(file => file.path === starter.entryFile)!.content,
    supportedTypes: ['ordering'],
    sessionRequirements: CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
  });
  assert.deepEqual(payload.supported_types, ACTIVE_STUDY_ITEM_TYPES);
  const partial = { ...payload, supported_types: ['ordering'] };
  const imported = parseEditableModuleJsonImport(JSON.stringify(partial), policy);
  assert.ok(imported.ok);
  assert.deepEqual(imported.parsed.supportedTypes, ACTIVE_STUDY_ITEM_TYPES);

  const fromFolder = (types?: readonly string[]) => prepareGithubFolderImport({
    files: [
      ...starter.files,
      {path:'studyverse.game.json',content:JSON.stringify({
        game_type: policy.id, supported_types: types, entry_file: starter.entryFile,
        session_requirements: CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
      })},
    ],
    skipped: 0,
  }, policy);
  for (const types of [undefined, ['ordering'], ACTIVE_STUDY_ITEM_TYPES]) {
    const folder = fromFolder(types);
    assert.deepEqual(folder.supportedTypes, ACTIVE_STUDY_ITEM_TYPES);
    assert.equal(folder.requiresSessionMetadataConfirmation, types?.length === 1);
  }
  const bare = prepareGithubFolderImport({files:starter.files,skipped:0}, policy);
  assert.deepEqual(bare.supportedTypes, ACTIVE_STUDY_ITEM_TYPES);
  assert.equal(bare.requiresSessionMetadataConfirmation, true);
  assert.throws(() => fromFolder(['retired']));
});

test('Saving a Session starter with a stale choice persists the full catalog', async () => {
  const sqlite = await OfflineSqliteDatabase.open({backend:new MemoryPersistenceBackend()});
  const repo = new StudyRepository(sqlite, new MemoryContentObjectBackend());
  const project = SESSION_STUDY_IDE_POLICY.buildStarterProject('vanilla', ['flashcard']);
  const {module} = await saveCategorySourceModule(repo, {
    policyId: 'study_session', name: 'Mixed session', bundleName: '', description: '',
    framework: 'vanilla', supportedTypes: ['flashcard'], installed: false, expectedToken: null,
    ...project, entryContent: project.files.find(file => file.path === project.entryFile)!.content,
  });
  assert.deepEqual(repo.getSavedSessionProject(module.id)?.supported_types, ACTIVE_STUDY_ITEM_TYPES);
});

test('sidebar migration preserves hide/show and retires collapsed mode',()=>{
  assert.deepEqual(parseSidebarPreference('{"mode":"collapsed","lastVisible":"collapsed"}'),{mode:'expanded'});
  const hidden=parseSidebarPreference('{"mode":"hidden","lastVisible":"collapsed"}');
  assert.deepEqual(hidden,{mode:'hidden'});
  assert.deepEqual(toggleSidebarVisibility(hidden),{mode:'expanded'});
  assert.deepEqual(toggleSidebarVisibility({mode:'expanded'}),{mode:'hidden'});
  assert.deepEqual(parseSidebarPreference('invalid'),{mode:'expanded'});
});

test('mobile IDE uses one persistent responsive workbench in each authoring category',()=>{
  const read=(path:string)=>readFileSync(new URL('../../../components/'+path,import.meta.url),'utf8');
  for(const path of ['views/GameModulesIdeView.tsx','ide/AdventureAuthoringWorkspace.tsx','ide/IndependentAuthoringWorkspace.tsx']){
    const source=read(path);
    assert(source.includes('<IdePaneSwitcher pane={mobilePane}'));
    assert(source.includes('data-ide-pane={mobilePane}'));
    for(const cls of ['ide-files-pane','ide-editor-pane','ide-preview-pane'])assert(source.includes(cls));
    assert(source.includes("setMobilePane('editor')"));
  }
  const shell=read('ui/AppShell.tsx'),fullscreen=read('ui/DeviceFullscreenSetting.tsx'),settings=read('views/SettingsView.tsx');
  assert(!shell.includes('Collapse sidebar'));assert(shell.includes('<DeviceFullscreenToggleButton />'));
  assert(fullscreen.includes("'Enter app fullscreen'"));assert(fullscreen.includes("'Exit app fullscreen'"));
  assert(settings.indexOf('>Display</h2>')<settings.indexOf('{/* Appearance & Accessibility */}'));
});

test('project toolbar separates metadata from primary actions and wraps long type labels',()=>{
  const source=readFileSync(new URL('../../../components/views/GameModulesIdeView.tsx',import.meta.url),'utf8');
  const css=readFileSync(new URL('../../../index.css',import.meta.url),'utf8');
  const toolbar=source.slice(source.indexOf('className="ide-project-toolbar'),source.indexOf('{detailsOpen && (',source.indexOf('className="ide-project-toolbar')));
  for(const name of ['ide-project-heading','ide-project-identity','ide-project-name','ide-project-meta','ide-project-support','ide-project-primary-actions','ide-project-export-tools'])assert(toolbar.includes(name),name);
  assert(!toolbar.includes('whitespace-nowrap'));
  assert(css.includes('.ide-project-support { flex: 0 0 100%;'));
  assert(css.includes('grid-template-columns: minmax(0,1fr) max-content'));
  assert(css.includes('@container ide-project-toolbar (min-width: 48rem)'));
});

test('games workspace header is authoring-only; study launch remains in the Library',()=>{
  const header=readFileSync(new URL('../../../components/ide/GameWorkspaceHeader.tsx',import.meta.url),'utf8');
  const app=readFileSync(new URL('../../../App.tsx',import.meta.url),'utf8');
  assert(!header.includes('Configure Study Session'));
  assert(!header.includes('onOpenStudyConfigurator'));
  for (const path of ['ide/SessionAuthoringWorkspace.tsx','ide/AdventureAuthoringWorkspace.tsx','ide/IndependentAuthoringWorkspace.tsx','views/GameModulesIdeView.tsx']) {
    const source = readFileSync(new URL('../../../components/'+path,import.meta.url),'utf8');
    assert(!/onOpenStudyConfigurator|canConfigureStudy/.test(source), path);
  }
  assert(!/onOpenStudyConfigurator|canConfigureStudy/.test(app));
  assert(app.includes('onConfigureMultiSetStudy={() => handleOpenPracticeSetup()}'));
});

test('Imports require the installed PlayCanvas version and the original source', () => {
  const project = {
    framework: 'vanilla' as const,
    entryFile: 'main.js',
    files: [{ path: 'main.js', content: "import { Entity } from 'playcanvas';\nexport function renderGame(){return new Entity();}" }],
  };
  const graph = resolveModuleGraph(project);
  const previous = createPackageDependencyLock(
    project.entryFile, graph.reachableFiles,
    graph.packages.map(pkg => ({ ...pkg, version: '2.10.0', assetPath: '/assets/studyverse-playcanvas-2.10.0.js' })),
    project.files
  );
  const verified = verifyProjectDependencyLock(graph.lock, project);
  assert.equal(verified.packages[0].version, LOCAL_PLAYCANVAS_VERSION);
  assert.deepEqual(verified, graph.lock);
  assert.throws(() => verifyProjectDependencyLock(previous, project), /lock mismatch/i);
  assert.throws(() => verifyProjectDependencyLock(graph.lock, {
    ...project, files: [{ ...project.files[0], content: project.files[0].content + ' // edited' }],
  }), /lock mismatch/i);
  for (const patch of [{version:'2.9.0'}, {assetPath:'/other.js'}, {builtinId:'other'}]) {
    assert.throws(() => verifyProjectDependencyLock({
      ...graph.lock, packages: [{...graph.lock.packages[0], ...patch}],
    }, project), /dependency lock/i);
  }
});

test('A comment ending in punctuation cannot hide an imported HUD function', () => {
  const { code } = transformUniversalModuleSource(`
    import { setText } from './hud.js';
    // Show the current speed.
    setText(label, speed);
    view. /* Keep the receiver. */ setText(label, speed);
  `, 'main.js', { availablePaths: new Set(['main.js', 'hud.js']) });
  assert.match(code, /__imp_0\.setText\(label, speed\)/);
  assert.equal(code.match(/__imp_0\.setText/g)?.length, 1);
});

test('SDK 11.0 rejects all previous dependency locks even when their source matches', () => {
  for (const version of ['1.0.0','2.0.0','3.0.0','5.0.0','6.0.0','7.0.0','8.0.0','9.0.0','10.0.0',...Array.from({length:44},(_,minor)=>'4.'+minor+'.0')]) {
    for (const engine of ['none','current','previous']) {
      const content = (engine === 'none' ? '' : "import {Entity} from 'playcanvas';\n") +
        "import { createLoop } from 'studyverse/sdk';\nexport function renderGame(){return createLoop(()=>{});}";
      const project = { framework:'vanilla' as const, entryFile:'main.js', files:[{path:'main.js', content}] };
      const graph = resolveModuleGraph(project);
      const lock = createPackageDependencyLock(project.entryFile, graph.reachableFiles,
        graph.packages.map(pkg => pkg.name === 'studyverse/sdk' ? {...pkg, version}
          : engine === 'previous' ? {...pkg, version:'2.10.0', assetPath:'/assets/studyverse-playcanvas-2.10.0.js'} : pkg),
        project.files);
      assert.notEqual(lock.lockHash, graph.lock.lockHash);
      assert.deepEqual(verifyProjectDependencyLock(graph.lock, project), graph.lock);
      assert.throws(() => verifyProjectDependencyLock(lock, project), /lock mismatch/i);
      assert.throws(() => verifyProjectDependencyLock(lock, {
        ...project, files:[{path:'main.js', content:content + ' // edited'}],
      }), /lock mismatch/i);
    }
  }
});

test('Editor explains retired SDK imports, including aliases, without flagging local helpers', () => {
  const inspect = (source: string) => resolveModuleGraph({
    entryFile:'main.js', files:[{path:'main.js', content:source}],
  }).diagnostics;
  for (const keyword of ['import','export']) {
    const binding=inspect(`${keyword} {bindGraphicsEngine as connect} from 'studyverse/sdk';`);
    assert.ok(binding.some(e=>e.severity==='error' && e.message.includes('registerPlayCanvasApp')));
    const audio=inspect(`${keyword} {createAudio as tones} from 'studyverse/sdk';`);
    assert.ok(audio.some(e=>e.severity==='error' && e.message.includes('loadSound') && e.message.includes('SoundComponent')));
    const messages=inspect(`${keyword} {createAnimationScheduler as poses} from 'studyverse/sdk';`);
    assert.ok(messages.some(e=>e.severity==='error' && e.message.includes('AnimComponent.evaluationInterval')));
  }
  assert.ok(inspect("import {createQualityHelper as quality} from 'studyverse/sdk';").some(e => e.message.includes('onPerformanceProfileChange')));
  assert.ok(inspect("export {createQualityHelper as quality} from 'studyverse/sdk';").some(e => e.message.includes('onPerformanceProfileChange')));
  assert.ok(inspect("import {createInput as controls} from 'studyverse/sdk';").some(e => e.message.includes('Keyboard')));
  assert.ok(inspect("import {createPhysicsSleep as idle} from 'studyverse/sdk';").some(e => e.message.includes('fixed-step')));
  const errors = inspect("import {createGameRenderer as make, prepareWebGLPrograms} from 'studyverse/sdk';");
  assert.ok(errors.some(e => e.message.includes('pc.createGraphicsDevice')));
  assert.ok(errors.some(e => e.message.includes('app.precompile')));
  assert.deepEqual(inspect('function createGameRenderer() {}'), []);
  assert.ok(inspect("import {createPlayCanvasApp as create} from 'studyverse/sdk';")
    .some(e=>e.severity==='error' && e.message.includes('AppOptions')));
});

test('AppBase replaces the full application entry point in imports, re-exports and engine locks',()=>{
  const project=(content:string)=>({framework:'vanilla' as const,entryFile:'main.js',files:[{path:'main.js',content}]});
  for (const keyword of ['import','export']) {
    const source=project(keyword+" {Application as Engine} from 'playcanvas';");
    assert.ok(resolveModuleGraph(source).diagnostics.some(d=>d.severity==='error' && d.message.includes('AppBase')));
  }
  const source=project("import {AppBase as Engine} from 'playcanvas'; export const make = c => new Engine(c);");
  const graph=resolveModuleGraph(source);
  assert.deepEqual(graph.diagnostics,[]);
  const obsolete=createPackageDependencyLock(source.entryFile,graph.reachableFiles,graph.packages.map(p=>({
    ...p,assetPath:'/assets/studyverse-playcanvas-'+LOCAL_PLAYCANVAS_VERSION+'.js'
  })),source.files);
  assert.throws(()=>verifyProjectDependencyLock(obsolete,source),/lock mismatch/i);
});
