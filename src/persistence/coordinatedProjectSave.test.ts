import assert from 'node:assert/strict';
import test from 'node:test';
import { OfflineSqliteDatabase,MemoryPersistenceBackend,LocalLibraryConflictError } from './sqliteDatabase';
import { StudyRepository,type SaveCustomGameModuleInput } from './repository';
import type { ProjectAssetMutation } from './projectAssetRecords';
const budget={maxFiles:2,maxFileBytes:64,maxTotalBytes:128};
function image(value=0,path='texture.png') {
  const bytes=new Uint8Array(33);
  bytes.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);bytes[32]=value;
  return [{path,bytes}];
}
function input(name='Test'):SaveCustomGameModuleInput {
  return {name,description:'',supported_types:['multiple_choice'],installed:false,source_code:'export function renderGame() {}'};
}
async function setup(backend=new MemoryPersistenceBackend()) {
  const db=await OfflineSqliteDatabase.open({backend});
  const repo=new StudyRepository(db);await repo.ensureBuiltinGameModules();
  return {db,repo,backend};
}
test('coordinated source and binary save creates and replaces a complete project',async()=>{
  const {db,repo,backend}=await setup();
  const first=await repo.saveCustomGameModuleWithAssets(input(),{expected:null,inputs:image(1),budget});
  assert.ok(first.revision);
  const expected=repo.getProjectAssetSaveToken(first.module.id);
  const second=await repo.saveCustomGameModuleWithAssets({...input('Renamed'),id:first.module.id},{expected,inputs:image(2),budget});
  const reopened=await OfflineSqliteDatabase.open({backend});
  assert.equal(new StudyRepository(reopened).listGameModules().find(m=>m.id===first.module.id)?.name,'Renamed');
  assert.deepEqual(await reopened.readProjectAssets(first.module.id,budget),second.revision);
  assert.notEqual(first.revision.revision,second.revision?.revision);
  await repo.saveCustomGameModuleWithAssets({...input('Plain'),id:first.module.id},{expected:repo.getProjectAssetSaveToken(first.module.id),inputs:[],budget});
  assert.equal(await db.readProjectAssets(first.module.id,budget),null);
  await repo.saveCustomGameModule({...input('Legacy edit'),id:first.module.id});
  db.close();reopened.close();
});
test('legacy saves and install cannot silently change an asset-bearing project',async()=>{
  const {db,repo}=await setup();
  const saved=await repo.saveCustomGameModuleWithAssets(input(),{expected:null,inputs:image(),budget});
  await assert.rejects(()=>repo.saveCustomGameModule({...input('Legacy'),id:saved.module.id}),/coordinated/i);
  await assert.rejects(()=>repo.setGameModuleInstalled(saved.module.id,true),/compatible runtime/i);
  await assert.rejects(()=>repo.installCompiledRunnableApp({id:saved.module.id,name:'Compiled',description:'',framework:'vanilla',supported_types:['multiple_choice'],compiled_html:'invalid'}),/coordinated/i);
  await assert.rejects(()=>repo.saveCustomGameModuleWithAssets({...input(),id:saved.module.id,installed:true},{expected:repo.getProjectAssetSaveToken(saved.module.id),inputs:image(1),budget}),/compatible runtime/i);
  assert.deepEqual(await db.readProjectAssets(saved.module.id,budget),saved.revision);
  db.close();
});
test('stale source or asset token and source path conflicts preserve old project',async()=>{
  const {db,repo}=await setup();
  const base=await repo.saveCustomGameModule(input());
  const stale=repo.getProjectAssetSaveToken(base.id);
  await repo.saveCustomGameModule({...input('Updated'),id:base.id});
  await assert.rejects(()=>repo.saveCustomGameModuleWithAssets({...input(),id:base.id},{expected:stale,inputs:image(),budget}),LocalLibraryConflictError);
  const expected=repo.getProjectAssetSaveToken(base.id);
  const first=await repo.saveCustomGameModuleWithAssets({...input('Valid'),id:base.id},{expected,inputs:image(),budget});
  await assert.rejects(()=>repo.saveCustomGameModuleWithAssets({...input(),id:base.id},{expected,inputs:image(2),budget}),LocalLibraryConflictError);
  await assert.rejects(()=>repo.saveCustomGameModuleWithAssets({...input(),id:base.id,files:[{path:'texture.png',content:'text'}],entry_file:'texture.png'},{expected:repo.getProjectAssetSaveToken(base.id),inputs:image(3),budget}),/conflicting/i);
  assert.equal(repo.listGameModules().find(m=>m.id===base.id)?.name,'Valid');
  assert.deepEqual(await db.readProjectAssets(base.id,budget),first.revision);
  db.close();
});
test('failed coordinated durable write never publishes source or binary changes',async()=>{
  class Backend extends MemoryPersistenceBackend {
    fail=false;
    override async compareAndSwapProjectAssets(expected:Uint8Array,bytes:Uint8Array,change:ProjectAssetMutation) {
      if(this.fail) throw Error('Simulated quota failure');
      return super.compareAndSwapProjectAssets(expected,bytes,change);
    }
  }
  const backend=new Backend();
  const {db,repo}=await setup(backend);
  const saved=await repo.saveCustomGameModuleWithAssets(input('Old'),{expected:null,inputs:image(),budget});
  backend.fail=true;
  await assert.rejects(()=>repo.saveCustomGameModuleWithAssets({...input('New'),id:saved.module.id},{expected:repo.getProjectAssetSaveToken(saved.module.id),inputs:image(1),budget}),/quota failure/i);
  const reopened=await OfflineSqliteDatabase.open({backend});
  for(const instance of [db,reopened]){
    assert.equal(new StudyRepository(instance).listGameModules().find(m=>m.id===saved.module.id)?.name,'Old');
    assert.deepEqual(await instance.readProjectAssets(saved.module.id,budget),saved.revision);
  }
  db.close();reopened.close();
});
