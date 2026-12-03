import assert from 'node:assert/strict';
import test from 'node:test';
import { OfflineSqliteDatabase, MemoryPersistenceBackend, LocalLibraryConflictError } from './sqliteDatabase';
import { StudyRepository } from './repository';
import { getAssetReference, projectAssetKey, type ProjectAssetMutation } from './projectAssetRecords';
const budget={maxFiles:2,maxFileBytes:64,maxTotalBytes:128};
function texture(value=0) {
  const bytes=new Uint8Array(33);
  bytes.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);
  bytes[32]=value;
  return [{path:'texture.png',bytes}];
}
async function setup(backend=new MemoryPersistenceBackend()) {
  const db=await OfflineSqliteDatabase.open({backend});
  const repo=new StudyRepository(db);
  await repo.ensureBuiltinGameModules();
  const game=await repo.saveCustomGameModule({name:'Asset test',description:'',supported_types:['multiple_choice'],installed:false,source_code:'export function renderGame() {}'});
  return {db,repo,game,backend};
}

test('asset reference and binary revision commit together and reopen; legacy backup rejects incomplete export/restore',async()=>{
  const {db,repo,game,backend}=await setup();
  const backup=repo.exportFullBackup();
  const first=await db.replaceProjectAssets(game.id,null,texture(1),budget);
  assert.ok(first);
  assert.equal(getAssetReference(db.raw,game.id),first.revision);
  const reopened=await OfflineSqliteDatabase.open({backend});
  assert.deepEqual(await reopened.readProjectAssets(game.id,budget),first);
  assert.throws(()=>repo.exportFullBackup(),/complete asset backup/i);
  await assert.rejects(()=>repo.restoreFullBackup(backup),/asset restore/i);
  await assert.rejects(()=>repo.deleteCustomGameModule(game.id),/FOREIGN KEY/i);
  assert.deepEqual(await db.readProjectAssets(game.id,budget),first);
  await db.replaceProjectAssets(game.id,first.revision,[],budget);
  assert.equal(await db.readProjectAssets(game.id,budget),null);
  assert.equal(repo.exportFullBackup().game_modules?.find(x=>x.id===game.id)?.name,game.name);
  db.close();reopened.close();
});
test('failed binary commit preserves previous durable reference and bytes',async()=>{
  class Backend extends MemoryPersistenceBackend {
    fail=false;
    override async compareAndSwapProjectAssets(expected:Uint8Array,bytes:Uint8Array,change:ProjectAssetMutation) {
      if(this.fail) throw Error('Simulated quota failure');
      return super.compareAndSwapProjectAssets(expected,bytes,change);
    }
  }
  const backend=new Backend();
  const {db,game}=await setup(backend);
  const first=await db.replaceProjectAssets(game.id,null,texture(1),budget);
  backend.fail=true;
  await assert.rejects(()=>db.replaceProjectAssets(game.id,first!.revision,texture(9),budget),/quota failure/i);
  const reopened=await OfflineSqliteDatabase.open({backend});
  assert.deepEqual(await reopened.readProjectAssets(game.id,budget),first);
  assert.deepEqual(await db.readProjectAssets(game.id,budget),first);
  db.close();reopened.close();
});
test('stale workspace and stale asset revisions cannot replace saved bytes',async()=>{
  const {db,game,backend}=await setup();
  const stale=await OfflineSqliteDatabase.open({backend});
  const first=await db.replaceProjectAssets(game.id,null,texture(1),budget);
  await assert.rejects(()=>stale.replaceProjectAssets(game.id,null,texture(2),budget),LocalLibraryConflictError);
  await assert.rejects(()=>db.replaceProjectAssets(game.id,null,texture(2),budget),LocalLibraryConflictError);
  assert.deepEqual(await db.readProjectAssets(game.id,budget),first);
  db.close();stale.close();
});
test('ordinary transactions cannot modify asset references and built-in assets are rejected',async()=>{
  const {db,game}=await setup();
  await assert.rejects(()=>db.replaceProjectAssets('standard',null,texture(),budget),/editable Standard/i);
  await assert.rejects(()=>db.runInTransaction(raw=>{raw.run('INSERT INTO game_asset_refs VALUES (?,?)',[game.id,'forged']);}),/coordinated/i);
  assert.equal(getAssetReference(db.raw,game.id),null);
  assert.deepEqual(projectAssetKey('account:a','project'),['game-assets','account:a','project']);
  assert.throws(()=>projectAssetKey('primary_db','project'),/account-scoped/i);
  db.close();
});
