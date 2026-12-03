import assert from 'node:assert/strict';
import test from 'node:test';
import { OfflineSqliteDatabase,MemoryPersistenceBackend } from './sqliteDatabase';
import { StudyRepository } from './repository';
import type { ProjectAssetMutation } from './projectAssetRecords';
import { FullLibraryBackupSchema } from '../engine/schemas';
import { decodeAssetLibraryBackup } from '../engine/runtime/assetLibraryBackup';

const limits={maxJsonBytes:1000000,maxProjects:3,maxAssets:4,maxAssetBytes:256,project:{maxFiles:2,maxFileBytes:64,maxTotalBytes:128}};
function texture(value:number) {
  const bytes=new Uint8Array(33);
  bytes.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);bytes[32]=value;
  return [{path:'texture.png',bytes}];
}
async function setup(backend=new MemoryPersistenceBackend()) {
  const db=await OfflineSqliteDatabase.open({backend});
  const repo=new StudyRepository(db);
  await repo.ensureBuiltinGameModules();
  return {db,repo,backend};
}
async function add(repo:StudyRepository,db:OfflineSqliteDatabase,name:string,value:number) {
  const game=await repo.saveCustomGameModule({name,description:'',supported_types:['multiple_choice'],installed:false,source_code:'export function renderGame() {}'});
  const revision=await db.replaceProjectAssets(game.id,null,texture(value),limits.project);
  return {game,revision};
}

test('v2 backup restores multiple projects and removes previous assets atomically; v1 reader rejects wrapper',async()=>{
  const source=await setup(),target=await setup();
  const a=await add(source.repo,source.db,'One',1),b=await add(source.repo,source.db,'Two',2);
  const old=await add(target.repo,target.db,'Old',3);
  const raw=await source.repo.exportAssetLibraryBackupJson(limits);
  assert.equal(FullLibraryBackupSchema.safeParse(JSON.parse(raw)).success,false);
  await target.repo.restoreAssetLibraryBackupJson(raw,limits);
  const reopened=await OfflineSqliteDatabase.open({backend:target.backend});
  assert.deepEqual((await reopened.readProjectAssets(a.game.id,limits.project))?.assets,a.revision?.assets);
  assert.deepEqual((await reopened.readProjectAssets(b.game.id,limits.project))?.assets,b.revision?.assets);
  assert.equal(new StudyRepository(reopened).listGameModules().some(m=>m.id===old.game.id),false);
  await assert.rejects(()=>reopened.readProjectAssets(old.game.id,limits.project),/editable Standard/i);
  // Restoring the same backup twice must not retain stale revisions.
  await target.repo.restoreAssetLibraryBackupJson(raw,limits);
  assert.deepEqual((await target.db.readProjectAssets(a.game.id,limits.project))?.assets,a.revision?.assets);
  source.db.close();target.db.close();reopened.close();
});

test('corrupt or incomplete version 2 backup is rejected before library replacement',async()=>{
  const {db,repo}=await setup();const a=await add(repo,db,'One',1);
  const raw=await repo.exportAssetLibraryBackupJson(limits);
  for(const mutate of [
    (v:any)=>{v.game_assets[0].entries[0].sha256='0'.repeat(64);},
    (v:any)=>{v.game_assets.push(v.game_assets[0]);},
    (v:any)=>{v.game_assets[0].moduleId='missing';},
    (v:any)=>{delete v.library.game_modules;},
    (v:any)=>{delete v.library.study_attempts;},
  ]) {
    const value=JSON.parse(raw);mutate(value);
    await assert.rejects(()=>repo.restoreAssetLibraryBackupJson(JSON.stringify(value),limits));
    assert.deepEqual(await db.readProjectAssets(a.game.id,limits.project),a.revision);
  }
  db.close();
});

test('aggregate project and byte limits and UTF-8 limits apply to whole backup',async()=>{
  const {db,repo}=await setup();
  await add(repo,db,'一',1);await add(repo,db,'二',2);
  const raw=await repo.exportAssetLibraryBackupJson(limits);
  await assert.rejects(()=>decodeAssetLibraryBackup(raw,{...limits,maxProjects:1}),/project limit/i);
  await assert.rejects(()=>decodeAssetLibraryBackup(raw,{...limits,maxAssets:1}),/count/i);
  await assert.rejects(()=>decodeAssetLibraryBackup(raw,{...limits,maxAssetBytes:65}),/byte budget/i);
  await assert.rejects(()=>decodeAssetLibraryBackup(raw,{...limits,maxJsonBytes:raw.length}),/UTF-8/i);
  await assert.rejects(()=>repo.exportAssetLibraryBackupJson({...limits,maxAssetBytes:65}),/byte budget/i);
  db.close();
});

test('failed multi-project durable write keeps previous full library and binaries',async()=>{
  class Backend extends MemoryPersistenceBackend {
    fail=false;
    override async compareAndSwapLibraryAssets(expected:Uint8Array,bytes:Uint8Array,changes:readonly ProjectAssetMutation[]) {
      if(this.fail) throw Error('Simulated quota failure');
      return super.compareAndSwapLibraryAssets(expected,bytes,changes);
    }
  }
  const source=await setup(),target=await setup(new Backend());
  await add(source.repo,source.db,'New one',1);await add(source.repo,source.db,'New two',2);
  const old=await add(target.repo,target.db,'Old',3);
  const raw=await source.repo.exportAssetLibraryBackupJson(limits);
  (target.backend as Backend).fail=true;
  await assert.rejects(()=>target.repo.restoreAssetLibraryBackupJson(raw,limits),/quota failure/i);
  assert.deepEqual(await target.db.readProjectAssets(old.game.id,limits.project),old.revision);
  const reopened=await OfflineSqliteDatabase.open({backend:target.backend});
  assert.deepEqual(await reopened.readProjectAssets(old.game.id,limits.project),old.revision);
  assert.equal(new StudyRepository(reopened).listGameModules().some(m=>m.name==='New one'),false);
  source.db.close();target.db.close();reopened.close();
});
