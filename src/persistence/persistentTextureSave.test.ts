import assert from 'node:assert/strict';
import test from 'node:test';
import {MemoryPersistenceBackend,OfflineSqliteDatabase,LocalLibraryConflictError} from './sqliteDatabase';
import {StudyRepository} from './repository';
import {LIBRARY_BACKUP_LIMITS,exportLibraryBackupJson} from '../services/libraryBackupService';
import type {ProjectAssetMutation} from './projectAssetRecords';

const input={name:'Texture project',description:'',supported_types:['multiple_choice' as const],installed:false,source_code:'export function renderGame() {}'};
function texture(value=1){
  const bytes=new Uint8Array(33);bytes.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);bytes[32]=value;
  return [{path:'texture.png',bytes}];
}
async function setup(backend=new MemoryPersistenceBackend()){
  const db=await OfflineSqliteDatabase.open({backend}),repo=new StudyRepository(db);await repo.ensureBuiltinGameModules();return {db,repo,backend};
}
const options={expected:null,inputs:texture(),budget:LIBRARY_BACKUP_LIMITS.project,backupLimits:LIBRARY_BACKUP_LIMITS};
test('staged full backup capacity rejects new binary project without a partial source save',async()=>{
  const {db,repo}=await setup();
  const saved=await repo.saveCustomGameModuleWithAssets(input,options);
  const before=await exportLibraryBackupJson(repo);
  await assert.rejects(()=>repo.saveCustomGameModuleWithAssets({...input,name:'Second'},{...options,backupLimits:{...LIBRARY_BACKUP_LIMITS,maxProjects:1}}),/project limit/i);
  await assert.rejects(()=>repo.saveCustomGameModuleWithAssets({...input,name:'Large'},{...options,backupLimits:{...LIBRARY_BACKUP_LIMITS,maxJsonBytes:1}}),/UTF-8 byte limit/i);
  assert.equal(repo.listGameModules().filter(m=>!m.is_builtin).length,1);
  assert.deepEqual((await repo.readSavedProjectAssets(saved.module.id,options.budget)).revision,saved.revision);
  assert.equal(JSON.parse(before).game_assets.length,1);db.close();
});
test('saved project load and explicit coordinated deletion preserve stale-token protection',async()=>{
  const {db,repo,backend}=await setup();
  const saved=await repo.saveCustomGameModuleWithAssets(input,options);
  const first=await repo.readSavedProjectAssets(saved.module.id,options.budget);
  await repo.saveCustomGameModuleWithAssets({...input,id:saved.module.id,name:'Updated'},{...options,expected:first.token,inputs:texture(2)});
  await assert.rejects(()=>repo.deleteCustomGameModuleWithAssets(first.token),LocalLibraryConflictError);
  const latest=await repo.readSavedProjectAssets(saved.module.id,options.budget);
  await repo.deleteCustomGameModuleWithAssets(latest.token);
  const reopened=await OfflineSqliteDatabase.open({backend});
  assert.deepEqual(new StudyRepository(reopened).listAssetBearingModuleIds(),[]);
  assert.equal(new StudyRepository(reopened).listGameModules().some(m=>m.id===saved.module.id),false);
  db.close();reopened.close();
});
test('failed coordinated deletion retains both source and exact assets',async()=>{
  class Backend extends MemoryPersistenceBackend {
    fail=false;
    override async compareAndSwapProjectAssets(expected:Uint8Array,bytes:Uint8Array,change:ProjectAssetMutation){
      if(this.fail)throw Error('Simulated durable failure');
      return super.compareAndSwapProjectAssets(expected,bytes,change);
    }
  }
  const backend=new Backend(),{db,repo}=await setup(backend);
  const saved=await repo.saveCustomGameModuleWithAssets(input,options);
  const loaded=await repo.readSavedProjectAssets(saved.module.id,options.budget);
  backend.fail=true;
  await assert.rejects(()=>repo.deleteCustomGameModuleWithAssets(loaded.token),/durable failure/i);
  assert.deepEqual((await repo.readSavedProjectAssets(saved.module.id,options.budget)).revision,saved.revision);
  db.close();
});
