import test from 'node:test';
import assert from 'node:assert/strict';
import {StudyRepository} from './repository';
import {MemoryPersistenceBackend,OfflineSqliteDatabase,LocalLibraryConflictError} from './sqliteDatabase';
import {createSessionStarter} from '../engine/runtime/sessionAuthoring';

test('public session source lifecycle saves multiple types, requires exact revision, reinstalls and reopens',async()=>{
  const backend=new MemoryPersistenceBackend(),db=await OfflineSqliteDatabase.open({backend});
  try{
    const repo=new StudyRepository(db);
    const starter=createSessionStarter(['flashcard','multiple_choice']);
    const input={name:'Session source',description:'Fixture',game_type:'study_session' as const,framework:'vanilla' as const,supported_types:['flashcard','multiple_choice'] as ('flashcard'|'multiple_choice')[],installed:true,source_code:starter.files[0].content,files:starter.files,entry_file:starter.entryFile};
    await assert.rejects(repo.saveCustomGameModule(input),/Unsupported game integration/);
    const saved=await repo.saveSessionSourceProject(input,null);
    assert.equal(saved.installed,false);assert.equal(saved.supported_types.length,2);
    assert.equal(repo.listGameModules({integrationType:'study_session'}).some(m=>m.id===saved.id&&!m.installed),true);
    assert.equal(repo.listInstalledGameModules().some(m=>m.id===saved.id),false);
    await repo.setGameModuleInstalled(saved.id,true);
    assert.equal(repo.getSavedSessionProject(saved.id)?.installed,true);
    await repo.setGameModuleInstalled(saved.id,false);
    const token=repo.getProjectAssetSaveToken(saved.id)!;
    const installed=await repo.setSessionSourceProjectInstalled(token,true);
    assert.equal(installed.installed,true);
    await assert.rejects(repo.saveSessionSourceProject({...input,id:saved.id,name:'Stale'},token),LocalLibraryConflictError);
    const revised=await repo.saveSessionSourceProject({...input,id:saved.id,name:'Revised'},repo.getProjectAssetSaveToken(saved.id)!);
    assert.equal(revised.id,saved.id);assert.equal(revised.installed,false);
    await assert.rejects(repo.saveSessionSourceProject({...input,id:saved.id,supported_types:['flashcard','flashcard']},repo.getProjectAssetSaveToken(saved.id)!),/distinct/);
    const reopened=await OfflineSqliteDatabase.open({backend});
    try{
      const recovered=new StudyRepository(reopened).listSessionSourceProjects();
      assert.equal(recovered.length,1);assert.equal(recovered[0].name,'Revised');assert.deepEqual(recovered[0].files,revised.files);assert.equal(recovered[0].installed,false);
    }finally{reopened.close();}
  }finally{db.close();}
});


test('verified React source project retains framework and multi-type metadata across install and reopen',async()=>{
  const backend=new MemoryPersistenceBackend(),db=await OfflineSqliteDatabase.open({backend});
  try{
    const repo=new StudyRepository(db),starter=createSessionStarter(['flashcard','multiple_choice'],'react');
    const saved=await repo.saveSessionSourceProject({name:'React fixture',description:'',framework:'react',supported_types:['flashcard','multiple_choice'],installed:false,source_code:starter.files[0].content,files:starter.files,entry_file:starter.entryFile},null);
    const installed=await repo.setSessionSourceProjectInstalled(repo.getProjectAssetSaveToken(saved.id)!,true);
    assert.equal(installed.framework,'react');assert.equal(installed.installed,true);
    const reopened=await OfflineSqliteDatabase.open({backend});try{const project=new StudyRepository(reopened).listSessionSourceProjects()[0];assert.equal(project.framework,'react');assert.deepEqual(project.files,installed.files);}finally{reopened.close();}
  }finally{db.close();}
});


test('Canvas source project retains verified framework through save install and reopen',async()=>{
  const backend=new MemoryPersistenceBackend(),db=await OfflineSqliteDatabase.open({backend});
  try{
    const repo=new StudyRepository(db),starter=createSessionStarter(['flashcard','multiple_choice'],'canvas2d');
    const saved=await repo.saveSessionSourceProject({name:'Canvas fixture',description:'',framework:'canvas2d',supported_types:['flashcard','multiple_choice'],installed:false,source_code:starter.files[0].content,files:starter.files,entry_file:starter.entryFile},null);
    const installed=await repo.setSessionSourceProjectInstalled(repo.getProjectAssetSaveToken(saved.id)!,true);
    assert.equal(installed.framework,'canvas2d');assert.equal(installed.installed,true);
    const reopened=await OfflineSqliteDatabase.open({backend});try{const project=new StudyRepository(reopened).listSessionSourceProjects()[0];assert.equal(project.framework,'canvas2d');assert.deepEqual(project.files,installed.files);}finally{reopened.close();}
  }finally{db.close();}
});


test('Web Components source project retains framework, scoped CSS and types through save install and reopen',async()=>{
  const backend=new MemoryPersistenceBackend(),db=await OfflineSqliteDatabase.open({backend});
  try{
    const repo=new StudyRepository(db),starter=createSessionStarter(['flashcard','multiple_choice'],'web_components');
    const saved=await repo.saveSessionSourceProject({name:'Element fixture',description:'',framework:'web_components',supported_types:['flashcard','multiple_choice'],installed:false,source_code:starter.files[0].content,files:starter.files,entry_file:starter.entryFile},null);
    const installed=await repo.setSessionSourceProjectInstalled(repo.getProjectAssetSaveToken(saved.id)!,true);
    assert.equal(installed.framework,'web_components');assert.equal(installed.installed,true);
    const reopened=await OfflineSqliteDatabase.open({backend});try{const project=new StudyRepository(reopened).listSessionSourceProjects()[0];assert.equal(project.framework,'web_components');assert.deepEqual(project.files,installed.files);}finally{reopened.close();}
  }finally{db.close();}
});


test('session source deletion rejects stale tokens and non-session records before compiling',async()=>{
  const db=await OfflineSqliteDatabase.open({backend:new MemoryPersistenceBackend()}),repo=new StudyRepository(db);
  try{
    await repo.ensureBuiltinGameModules();
    const starter=createSessionStarter(['flashcard','multiple_choice']);
    const saved=await repo.saveSessionSourceProject({name:'Original',description:'',framework:'vanilla',supported_types:['flashcard','multiple_choice'],installed:false,source_code:starter.files[0].content,files:starter.files,entry_file:starter.entryFile},null);
    const stale=repo.getProjectAssetSaveToken(saved.id)!;
    const revised=await repo.saveSessionSourceProject({...saved,name:'Revised'},stale);
    await assert.rejects(()=>repo.retainSessionRunnableAndDeleteSource(stale),LocalLibraryConflictError);
    await assert.rejects(()=>repo.retainSessionRunnableAndDeleteSource(repo.getProjectAssetSaveToken('standard')!),/editable session/);
    assert.deepEqual(repo.getSavedSessionProject(saved.id),revised);
    assert.equal(repo.listSessionRunnableProjects().length,0);
  }finally{db.close();}
});

import {CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS} from '../engine/runtime/sessionCompatibility';
import {buildSavedSessionRunnableApp} from '../engine/runtime/sessionRunnableBuilder';
import {parseSessionRunnableApp} from '../engine/runtime/sessionRunnableImport';

test('session_requirements persist across reopen, retain-as-runnable v2 conversion, and full library backup/restore',async()=>{
  const prevFetch=globalThis.fetch;
  globalThis.fetch=async(input:RequestInfo|URL)=>{
    if(String(input)==='/assets/studyverse-session-host-v1.js'){
      return new Response('/* stub */window.StudyVerseSessionStandalone={startStandaloneSession(){}};');
    }
    throw new Error('Unexpected fetch: '+String(input));
  };
  const backend=new MemoryPersistenceBackend(),db=await OfflineSqliteDatabase.open({backend});
  try{
    const repo=new StudyRepository(db);
    await repo.ensureBuiltinGameModules();
    const starter=createSessionStarter(['flashcard','multiple_choice']);
    const saved=await repo.saveSessionSourceProject({
      name:'Continuous Source',
      description:'Requires continuous encounter',
      framework:'vanilla',
      supported_types:['flashcard','multiple_choice'],
      installed:false,
      session_requirements:CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS,
      source_code:starter.files[0].content,
      files:starter.files,
      entry_file:starter.entryFile,
    },null);
    assert.deepEqual(saved.session_requirements,CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS);

    const backup=repo.exportFullBackup();
    const html=await buildSavedSessionRunnableApp(saved);
    const parsed=parseSessionRunnableApp(html);
    assert.equal(parsed.manifest.version,2);
    assert.deepEqual(parsed.manifest.session_requirements,CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS);

    const retained=await repo.retainSessionRunnableAndDeleteSource(repo.getProjectAssetSaveToken(saved.id)!);
    assert.equal(retained.is_compiled_app,true);
    assert.deepEqual(retained.session_requirements,CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS);

    const restoredDb=await OfflineSqliteDatabase.open({backend:new MemoryPersistenceBackend()});
    try{
      const restoredRepo=new StudyRepository(restoredDb);
      await restoredRepo.restoreFullBackup(backup);
      const restored=restoredRepo.getSavedSessionProject(saved.id);
      assert.deepEqual(restored?.session_requirements,CONTINUOUS_ENCOUNTER_SESSION_REQUIREMENTS);
    }finally{restoredDb.close();}
  }finally{
    globalThis.fetch=prevFetch;
    db.close();
  }
});

import { SESSION_ASSET_LIMITS } from '../engine/runtime/sessionAssetInspection.js';
import { LIBRARY_BACKUP_LIMITS } from '../services/libraryBackupService';

function validTriangleGlb(): Uint8Array {
  const doc = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: 36 }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: [{ mesh: 0 }],
    scenes: [{ nodes: [0] }],
    scene: 0,
  };
  const bin = new Uint8Array(36);
  new Float32Array(bin.buffer).set([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const j = Math.ceil(json.length / 4) * 4;
  const out = new Uint8Array(28 + j + 36);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, out.length, true);
  view.setUint32(12, j, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.fill(32, 20, 20 + j);
  out.set(json, 20);
  view.setUint32(20 + j, 36, true);
  view.setUint32(24 + j, 0x004e4942, true);
  out.set(bin, 28 + j);
  return out;
}

const VALID_PNG_1X1 = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='),
  (c) => c.charCodeAt(0)
);

test('Vanilla session coordinated source+asset save, CAS, install validation, rollback, and coordinated deletion work atomically', async () => {
  const backend = new MemoryPersistenceBackend();
  const db = await OfflineSqliteDatabase.open({ backend });
  const decoder = async () => ({ width: 1, height: 1 });
  try {
    const repo = new StudyRepository(db);
    await repo.ensureBuiltinGameModules();
    const vanilla = createSessionStarter(['flashcard', 'multiple_choice'], 'vanilla');
    const react = createSessionStarter(['flashcard', 'multiple_choice'], 'react');

    // Reject non-vanilla framework with binary assets
    await assert.rejects(
      () =>
        repo.saveSessionSourceProjectWithAssets(
          {
            name: 'React Invalid',
            description: '',
            framework: 'react',
            supported_types: ['flashcard', 'multiple_choice'],
            installed: false,
            source_code: react.files[0].content,
            files: react.files,
            entry_file: react.entryFile,
          },
          { expected: null, inputs: [{ path: 'assets/sprite.png', bytes: VALID_PNG_1X1 }], decoder }
        ),
      /Vanilla Session/i
    );
    assert.equal(repo.listSessionSourceProjects().length, 0);

    // Reject invalid PNG dimensions before creating record
    await assert.rejects(
      () =>
        repo.saveSessionSourceProjectWithAssets(
          {
            name: 'Bad PNG',
            description: '',
            framework: 'vanilla',
            supported_types: ['flashcard'],
            installed: false,
            source_code: vanilla.files[0].content,
            files: vanilla.files,
            entry_file: vanilla.entryFile,
          },
          {
            expected: null,
            inputs: [{ path: 'assets/sprite.png', bytes: VALID_PNG_1X1 }],
            decoder: async () => ({ width: 99, height: 99 }),
          }
        ),
      /dimensions/i
    );
    assert.equal(repo.listSessionSourceProjects().length, 0);

    // Atomic save with PNG + GLB
    const saved = await repo.saveSessionSourceProjectWithAssets(
      {
        name: 'Session 3D Studio',
        description: 'Coordinated assets',
        framework: 'vanilla',
        supported_types: ['flashcard', 'multiple_choice'],
        installed: false,
        source_code: vanilla.files[0].content,
        files: vanilla.files,
        entry_file: vanilla.entryFile,
      },
      {
        expected: null,
        inputs: [
          { path: 'assets/tile.png', bytes: VALID_PNG_1X1 },
          { path: 'assets/hero.glb', bytes: validTriangleGlb() },
        ],
        budget: SESSION_ASSET_LIMITS.assets,
        backupLimits: LIBRARY_BACKUP_LIMITS,
        decoder,
      }
    );
    assert.ok(saved.revision);
    assert.equal(saved.module.installed, false);
    assert.deepEqual(repo.listAssetBearingModuleIds(), [saved.module.id]);

    // Uncoordinated saveSessionSourceProject must fail while assets are attached
    const token1 = repo.getProjectAssetSaveToken(saved.module.id)!;
    assert.ok(token1.assetRevision);
    await assert.rejects(
      () =>
        repo.saveSessionSourceProject(
          { ...saved.module, name: 'Bypass' },
          token1
        ),
      /coordinated source and asset save/i
    );

    // Stale CAS token rejected
    const updated = await repo.saveSessionSourceProjectWithAssets(
      { ...saved.module, name: 'Updated 3D' },
      {
        expected: token1,
        inputs: [{ path: 'assets/hero.glb', bytes: validTriangleGlb() }],
        budget: SESSION_ASSET_LIMITS.assets,
        backupLimits: LIBRARY_BACKUP_LIMITS,
        decoder,
      }
    );
    assert.equal(updated.module.name, 'Updated 3D');
    assert.notEqual(updated.revision?.revision, saved.revision?.revision);
    await assert.rejects(
      () =>
        repo.saveSessionSourceProjectWithAssets(
          { ...saved.module, name: 'Stale' },
          { expected: token1, inputs: [] }
        ),
      LocalLibraryConflictError
    );

    // Install validates saved assets & installs cleanly; stale token fails
    const token2 = repo.getProjectAssetSaveToken(saved.module.id)!;
    const installed = await repo.setSessionSourceProjectInstalled(token2, true, decoder);
    assert.equal(installed.installed, true);
    await assert.rejects(() => repo.setSessionSourceProjectInstalled(token2, false, decoder), LocalLibraryConflictError);

    // Clear assets atomically then verify source-only state
    const token3 = repo.getProjectAssetSaveToken(saved.module.id)!;
    const cleared = await repo.saveSessionSourceProjectWithAssets(
      { ...installed, name: 'Cleared' },
      { expected: token3, inputs: [] }
    );
    assert.equal(cleared.revision, null);
    assert.deepEqual(repo.listAssetBearingModuleIds(), []);

    // Re-attach GLB and delete project + assets atomically via deleteSessionProject
    const token4 = repo.getProjectAssetSaveToken(saved.module.id)!;
    await repo.saveSessionSourceProjectWithAssets(
      { ...cleared.module, name: 'Reattached' },
      { expected: token4, inputs: [{ path: 'assets/hero.glb', bytes: validTriangleGlb() }], decoder }
    );
    const token5 = repo.getProjectAssetSaveToken(saved.module.id)!;
    await assert.rejects(() => repo.deleteSessionProject(token4), LocalLibraryConflictError);
    await repo.deleteSessionProject(token5);

    const reopened = await OfflineSqliteDatabase.open({ backend });
    try {
      const fresh = new StudyRepository(reopened);
      assert.equal(fresh.getSavedSessionProject(saved.module.id), undefined);
      assert.deepEqual(fresh.listAssetBearingModuleIds(), []);
    } finally {
      reopened.close();
    }
  } finally {
    db.close();
  }
});

test('retainSessionRunnableAndDeleteSource converts Vanilla asset project to compiled v3 HTML atomically and saveSessionRunnableProject verifies v3 assets', async () => {
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL) => {
    if (String(input) === '/assets/studyverse-session-host-v1.js') {
      return new Response('/* stub */window.StudyVerseSessionStandalone={startStandaloneSession(){}};');
    }
    throw new Error('Unexpected fetch: ' + String(input));
  };
  const backend = new MemoryPersistenceBackend();
  const db = await OfflineSqliteDatabase.open({ backend });
  const decoder = async () => ({ width: 1, height: 1 });
  try {
    const repo = new StudyRepository(db);
    await repo.ensureBuiltinGameModules();
    const vanilla = createSessionStarter(['flashcard', 'multiple_choice'], 'vanilla');
    const saved = await repo.saveSessionSourceProjectWithAssets(
      {
        name: 'Convertible 3D Session',
        description: 'Converts to v3 compiled app',
        framework: 'vanilla',
        supported_types: ['flashcard', 'multiple_choice'],
        installed: false,
        source_code: vanilla.files[0].content,
        files: vanilla.files,
        entry_file: vanilla.entryFile,
      },
      {
        expected: null,
        inputs: [
          { path: 'assets/tile.png', bytes: VALID_PNG_1X1 },
          { path: 'assets/hero.glb', bytes: validTriangleGlb() },
        ],
        budget: SESSION_ASSET_LIMITS.assets,
        backupLimits: LIBRARY_BACKUP_LIMITS,
        decoder,
      }
    );
    const staleToken = repo.getProjectAssetSaveToken(saved.module.id)!;
    const updated = await repo.saveSessionSourceProjectWithAssets(
      { ...saved.module, name: 'Ready Convert' },
      {
        expected: staleToken,
        inputs: [
          { path: 'assets/tile.png', bytes: VALID_PNG_1X1 },
          { path: 'assets/hero.glb', bytes: validTriangleGlb() },
        ],
        budget: SESSION_ASSET_LIMITS.assets,
        backupLimits: LIBRARY_BACKUP_LIMITS,
        decoder,
      }
    );
    await assert.rejects(() => repo.retainSessionRunnableAndDeleteSource(staleToken, decoder), LocalLibraryConflictError);

    const currentToken = repo.getProjectAssetSaveToken(updated.module.id)!;
    const retained = await repo.retainSessionRunnableAndDeleteSource(currentToken, decoder);
    assert.equal(retained.is_compiled_app, true);
    assert.deepEqual(repo.listAssetBearingModuleIds(), []);
    const parsedRetained = parseSessionRunnableApp(retained.compiled_html!);
    assert.equal(parsedRetained.manifest.version, 3);
    assert.equal(parsedRetained.assets?.length, 2);

    // Import compiled v3 HTML succeeds with matching PNG decoder and fails on mismatched dimensions
    const imported = await repo.saveSessionRunnableProject(retained.compiled_html!, decoder);
    assert.equal(imported.is_compiled_app, true);
    await assert.rejects(
      () => repo.saveSessionRunnableProject(retained.compiled_html!, async () => ({ width: 8, height: 8 })),
      /dimensions/i
    );
  } finally {
    globalThis.fetch = prevFetch;
    db.close();
  }
});


