import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdventureStarter} from './adventureAuthoring';
import {buildAdventureSandboxDocument} from './adventureSandboxDocument';
import {ADVENTURE_MANIFEST_TAG,ADVENTURE_CONFIG_TAG,ADVENTURE_TOKEN_SLOT,type AdventureRunnableManifest} from './adventureRunnableContract';
import {parseAdventureRunnableApp,assertAdventureRunnableRecord} from './adventureRunnableImport';
import {MemoryPersistenceBackend,OfflineSqliteDatabase} from '../../persistence/sqliteDatabase';
import {StudyRepository} from '../../persistence/repository';
import {exportLibraryBackupJson,prepareLibraryBackup,restoreReviewedLibraryBackup} from '../../services/libraryBackupService';
const metadata:AdventureRunnableManifest={format:'studyverse-adventure-runnable-app',version:1,game_type:'study_adventure',name:'Sample World',bundle_name:null,description:'',framework:'vanilla',supported_types:['multiple_choice'],state_version:2,built_at:'2026-12-04T00:00:00Z'};
function fixture(){
  const starter=createAdventureStarter(metadata.supported_types,'vanilla');
  const guestDocument=buildAdventureSandboxDocument({framework:'vanilla',files:starter.files,entryFile:starter.entryFile,sourceCode:starter.files.find(f=>f.path===starter.entryFile)!.content},ADVENTURE_TOKEN_SLOT);
  const json=(v:unknown)=>JSON.stringify(v).replace(/</g,'\\u003c');
  const raw=ADVENTURE_MANIFEST_TAG+json(metadata)+'</script>'+ADVENTURE_CONFIG_TAG+json({manifest:metadata,guestDocument,queue:[]})+'</script><script>throw Error("untrusted outer host")</script>';
  return {raw,guestDocument};
}
test('Adventure runnable import extracts only isolated guest and validates exact metadata',()=>{
  const {raw,guestDocument}=fixture();
  assert.deepEqual(parseAdventureRunnableApp(raw),{manifest:metadata,guestDocument});
  for(const changed of [raw+ADVENTURE_MANIFEST_TAG,raw.replace(ADVENTURE_TOKEN_SLOT,'bad-slot'),raw.replace('"state_version":2','"state_version":3')])assert.throws(()=>parseAdventureRunnableApp(changed));
});
test('compiled Adventure install and v3 backup restore keep save state and reset install flag',async()=>{
  const db=await OfflineSqliteDatabase.open({backend:new MemoryPersistenceBackend()}),other=await OfflineSqliteDatabase.open({backend:new MemoryPersistenceBackend()});
  try{
    const repo=new StudyRepository(db),target=new StudyRepository(other);await repo.ensureBuiltinGameModules();await target.ensureBuiltinGameModules();
    const saved=await repo.saveAdventureRunnableProject(fixture().raw);assert.equal(saved.installed,false);assert.equal(saved.state_version,2);
    const installed=await repo.setAdventureProjectInstalled(repo.getProjectAssetSaveToken(saved.id)!,true);assertAdventureRunnableRecord(installed);
    const scope={moduleId:saved.id,integrationType:'study_adventure' as const};
    assert.equal((await repo.createScopedGameSavePort(repo.getAdventureLaunchToken(saved.id)).write({scope,expectedRevision:null,stateVersion:2,state:{steps:4}})).ok,true);
    const raw=await exportLibraryBackupJson(repo),prepared=await prepareLibraryBackup(raw);assert.equal(prepared.review.version,3);
    await restoreReviewedLibraryBackup(target,prepared);
    const restored=target.getSavedAdventureProject(saved.id)!;assert.equal(restored.installed,false);assertAdventureRunnableRecord(restored);
    assert.deepEqual((await target.readGameSave(scope))?.state,{steps:4});
  }finally{db.close();other.close();}
});
