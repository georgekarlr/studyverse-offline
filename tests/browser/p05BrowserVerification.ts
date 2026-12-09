import {SessionPracticeLaunchView} from '../../src/components/player/PracticePlayerView';
import {SESSION_ASSET_LIMITS} from '../../src/engine/runtime/sessionAssetInspection.js';
import {buildSavedSessionRunnableApp} from '../../src/engine/runtime/sessionRunnableBuilder';
import {parseSessionRunnableApp} from '../../src/engine/runtime/sessionRunnableImport';
import {verifyAdventureRuntimeFixture} from './p07AdventureFixture';
import {verifyPersistentSessionFixture} from './p06SessionFixture';
import {verifyReactSessionFixture} from './p06ReactSessionFixture';
import {verifyCanvasSessionFixture} from './p06CanvasSessionFixture';
import {verifyElementSessionFixture} from './p06ElementSessionFixture';
import {verifyRunnableSessionFixture,verifySessionSourceConversionFixture,verifyContinuousStarterFixture} from './p06RunnableSessionFixture';
import {verifySessionPracticeFixture,verifySessionSetupFixture} from './p06PracticeFixture';
import {verifySessionAuthoringFixture,verifySessionDistributionFixture,verifySharedSessionIdeRoute} from './p06AuthoringFixture';
import { CANONICAL_SEED_FIXTURE } from '../../src/data/seedStudySet';
import { prepareStandardStudyRuntime } from '../../src/engine/runtime/prepareRuntime';
import { createRuntimeMessageSession } from '../../src/engine/runtime/runtimeMessageGate';
import { IndexedDbAssetRevisionBackend, ScopedAssetRevisionStore } from '../../src/persistence/assetRevisionStore';
import { createP05WebGlFixture } from './p05WebGlFixture';
import { createP05TextureFixture } from './p05TextureFixture';
import {verifyBabylonFixture,createP05BabylonTextureFixture} from './p05BabylonFixture';
import { verifyThreeFixture,createP05ThreeTextureFixture } from './p05ThreeFixture';
import { prepareCandidateAssetBytes } from '../../src/engine/runtime/assetPreflight';
import { prepareNativeWebGlPreviewAssets } from '../../src/engine/runtime/nativeWebGlPreview';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { CustomIdeGameRunner } from '../../src/components/games/GeneralModuleGames';
import { GameModulesIdeView } from '../../src/components/views/GameModulesIdeView';
import { SettingsView } from '../../src/components/views/SettingsView';
import { PracticePlayerView } from '../../src/components/player/PracticePlayerView';
import type { PracticeLaunchConfig } from '../../src/types/study';
import { exportLibraryBackupJson,LIBRARY_BACKUP_LIMITS,prepareLibraryBackup,restoreReviewedLibraryBackup } from '../../src/services/libraryBackupService';
import initSqlJs from 'sql.js';
import { IndexedDbPersistenceBackend, OfflineSqliteDatabase, SQLITE_VERIFICATION_DB_PREFIX, LocalLibraryConflictError, LIBRARY_IDB_VERSION, MemoryPersistenceBackend } from '../../src/persistence/sqliteDatabase';
import { StudyRepository } from '../../src/persistence/repository';
import { AtomicAssetWorkspaceExperiment, IndexedDbAtomicWorkspaceBackend, WORKSPACE_EXPERIMENT_PREFIX, WORKSPACE_SNAPSHOT_STORE, WORKSPACE_ASSET_STORE } from '../../src/persistence/atomicAssetWorkspace';

const button = document.querySelector<HTMLButtonElement>('#run')!;
const stage = document.querySelector<HTMLDivElement>('#stage')!;
const report = document.querySelector<HTMLPreElement>('#report')!;
const log = (text: string) => { report.textContent += text + '\n'; };
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
const budget = { maxFiles: 2, maxFileBytes: 4096, maxTotalBytes: 8192 }; // Test only.
const DB_PREFIX = 'studyverse_p05_asset_experiment_';
const STORE = 'project_revisions';

function deleteExperimentDatabase(name: string): Promise<void> {
  check(name.startsWith(DB_PREFIX) || name.startsWith(WORKSPACE_EXPERIMENT_PREFIX) || name.startsWith(SQLITE_VERIFICATION_DB_PREFIX), 'Refusing to remove a non-experiment database.');
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('Experiment database cleanup failed.'));
    request.onblocked = () => reject(new Error('Experiment database cleanup blocked.'));
  });
}

async function pngBytes(color: string): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d');
  check(context, 'Canvas 2D unavailable.');
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
    (value) => value ? resolve(value) : reject(new Error('PNG encoding failed.')), 'image/png'
  ));
  const bitmap = await createImageBitmap(blob);
  try { check(bitmap.width === 1 && bitmap.height === 1, 'PNG decode failed.'); }
  finally { bitmap.close(); }
  return new Uint8Array(await blob.arrayBuffer());
}

// Exercise actual browser rollback, not a mock quota error. Only touch our
// unique disposable experiment database; never open the study database.
async function abortExperimentDelete(name: string): Promise<void> {
  check(name.startsWith(DB_PREFIX), 'Invalid experiment database.');
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      let intentional = false;
      tx.oncomplete = () => reject(new Error('Deletion unexpectedly committed.'));
      tx.onabort = () => intentional ? resolve() : reject(tx.error ?? new Error('Unexpected abort.'));
      const request = tx.objectStore(STORE).delete(['probe-owner-a', 'probe-module']);
      request.onsuccess = () => { intentional = true; tx.abort(); };
    });
  } finally { db.close(); }
}

async function verifyStorage() {
  check(typeof indexedDB !== 'undefined', 'IndexedDB unavailable.');
  check(globalThis.isSecureContext && crypto.subtle && typeof crypto.randomUUID === 'function', 'Secure browser context required.');
  const name = DB_PREFIX + crypto.randomUUID();
  try {
    const first = await pngBytes('#149460');
    const second = await pngBytes('#3050b0');
    const a = new ScopedAssetRevisionStore('probe-owner-a', new IndexedDbAssetRevisionBackend(name));
    const b = new ScopedAssetRevisionStore('probe-owner-b', new IndexedDbAssetRevisionBackend(name));
    const saved = await a.replace('probe-module', null, [{path:'texture.png', bytes:first}], [], budget);
    const reopened = new ScopedAssetRevisionStore('probe-owner-a', new IndexedDbAssetRevisionBackend(name));
    const read = await reopened.read('probe-module');
    check(read?.revision === saved.revision, 'Revision did not survive connection reopen.');
    check(read.assets[0].descriptor.sha256 === saved.assets[0].descriptor.sha256 &&
      read.assets[0].bytes.length === first.length &&
      read.assets[0].bytes.every((value, i) => value === first[i]), 'Stored bytes changed.');
    check(await b.read('probe-module') === null, 'Owner isolation failed.');
    check(await a.read('other-module') === null, 'Module isolation failed.');
    await abortExperimentDelete(name);
    check((await reopened.read('probe-module'))?.revision === saved.revision, 'Aborted transaction lost prior revision.');
    const racers = await Promise.allSettled([
      a.replace('probe-module', saved.revision, [{path:'texture.png', bytes:first}], [], budget),
      reopened.replace('probe-module', saved.revision, [{path:'texture.png', bytes:second}], [], budget),
    ]);
    check(racers.filter((r) => r.status === 'fulfilled').length === 1 &&
      racers.filter((r) => r.status === 'rejected').length === 1, 'Stale write protection failed.');
    const current = await reopened.read('probe-module');
    check(current && current.revision !== saved.revision, 'No new revision committed.');
    await reopened.remove('probe-module', current.revision);
    check(await reopened.read('probe-module') === null, 'Revision deletion failed.');
    log('PASS: real PNG encode/decode, IndexedDB save/reopen, owner/module isolation, rollback, stale-write conflict and deletion.');
  } finally {
    await deleteExperimentDatabase(name);
  }
}

async function verifyAtomicWorkspace() {
  const name = WORKSPACE_EXPERIMENT_PREFIX + crypto.randomUUID();
  const owner = 'probe-owner';
  const moduleId = 'probe-module';
  const sql = await initSqlJs({useOldExtensionFunctions: false, locateFile: (file) => '/' + file});
  try {
    const store = new AtomicAssetWorkspaceExperiment(owner, sql, new IndexedDbAtomicWorkspaceBackend(name));
    const saved = await store.replace(moduleId, null, [{path:'texture.png',bytes:await pngBytes('#149460')}], [], budget);
    check(saved.snapshot && saved.assets, 'Workspace save failed.');
    const reopened = new AtomicAssetWorkspaceExperiment(owner, sql, new IndexedDbAtomicWorkspaceBackend(name));
    check((await reopened.read(moduleId)).assets?.revision === saved.assets.revision, 'Snapshot and asset reopen mismatch.');
    // Abort after both real stores have received deletion requests. Never
    // target existing application data or try to exhaust origin quota.
    const db = await new Promise<IDBDatabase>((resolve,reject) => {
      const request = indexedDB.open(name, 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      await new Promise<void>((resolve,reject) => {
        const tx = db.transaction([WORKSPACE_SNAPSHOT_STORE,WORKSPACE_ASSET_STORE],'readwrite');
        let intentional = false;
        tx.oncomplete = () => reject(new Error('Experiment deletion unexpectedly committed.'));
        tx.onabort = () => intentional ? resolve() : reject(tx.error ?? new Error('Unexpected workspace abort.'));
        tx.objectStore(WORKSPACE_SNAPSHOT_STORE).delete(owner);
        const deletion = tx.objectStore(WORKSPACE_ASSET_STORE).delete([owner,moduleId]);
        deletion.onsuccess = () => { intentional = true; tx.abort(); };
      });
    } finally { db.close(); }
    const after = await reopened.read(moduleId);
    check(after.snapshot?.revision === saved.snapshot.revision && after.assets?.revision === saved.assets.revision, 'Cross-store abort lost data.');
    const racers = await Promise.allSettled([
      store.replace('another',saved.snapshot.revision,[{path:'texture.png',bytes:await pngBytes('#225588')}],[],budget),
      reopened.remove(moduleId,saved.snapshot.revision),
    ]);
    check(racers.filter(r=>r.status==='fulfilled').length===1,'Account revision CAS failed.');
    await reopened.read(moduleId);
    await reopened.read('another');
    log('PASS: actual SQL.js metadata and binary IndexedDB stores commit together, reopen, abort and reject stale account writes.');
  } finally { await deleteExperimentDatabase(name); }
}

async function verifyLivePersistencePath() {
  const name = SQLITE_VERIFICATION_DB_PREFIX + crypto.randomUUID();
  const opened: OfflineSqliteDatabase[] = [];
  try {
    // Use the same backend and database class as the app, with a dedicated
    // disposable database name. Preserve existing v1 record keys and format.
    const legacy = new IndexedDbPersistenceBackend('primary_db',name);
    const source = await OfflineSqliteDatabase.open({backend:legacy});
    opened.push(source);
    const original = await legacy.loadBytes();
    check(original, 'Legacy snapshot missing.');
    const account = new IndexedDbPersistenceBackend('account:probe-a',name);
    await account.saveBytes(original);
    const a = await OfflineSqliteDatabase.open({backend:account});
    const stale = await OfflineSqliteDatabase.open({backend:new IndexedDbPersistenceBackend('account:probe-a',name)});
    const other = await OfflineSqliteDatabase.open({backend:new IndexedDbPersistenceBackend('account:probe-b',name)});
    opened.push(a,stale,other);
    const repo = new StudyRepository(a);
    await repo.ensureBuiltinGameModules();
    await repo.savePreferences({...repo.getPreferences(),theme:'light'});
    let conflict = false;
    try { await stale.runInTransaction(db=>{db.run("UPDATE user_preferences SET theme='dark' WHERE id=1");}); }
    catch (error) { conflict = error instanceof LocalLibraryConflictError; }
    check(conflict,'Stale tab overwrite was not rejected.');
    const reopened = await OfflineSqliteDatabase.open({backend:account});
    opened.push(reopened);
    check(new StudyRepository(reopened).getPreferences().theme==='light','Durable preference missing.');
    check(new StudyRepository(other).getPreferences().theme==='dark','Other account changed.');
    check((await legacy.loadBytes())?.every((v,i)=>v===original[i]),'Legacy bytes changed.');
    // Abort a real storage write at the transaction boundary; no quota stress.
    const sql = await new Promise<IDBDatabase>((resolve,reject)=>{
      const req=indexedDB.open(name,LIBRARY_IDB_VERSION);
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
    try {
      await new Promise<void>((resolve,reject)=>{
        const tx=sql.transaction('database','readwrite');
        tx.oncomplete=()=>reject(new Error('Expected transaction abort.'));
        tx.onabort=()=>resolve();
        const req=tx.objectStore('database').delete('account:probe-a');
        req.onsuccess=()=>tx.abort();
      });
    } finally { sql.close(); }
    const after = await OfflineSqliteDatabase.open({backend:account});
    opened.push(after);
    check(new StudyRepository(after).getPreferences().theme==='light','Aborted write lost the saved library.');
    log('PASS: live SQLite persistence classes preserve legacy/account bytes, reject stale tab writes and reopen after abort.');
  } finally {
    for (const db of opened.reverse()) db.close();
    await deleteExperimentDatabase(name);
  }
}

async function verifyCoordinatedAssets() {
  const name=SQLITE_VERIFICATION_DB_PREFIX+crypto.randomUUID();
  const opened:OfflineSqliteDatabase[]=[];
  try {
    const backend=new IndexedDbPersistenceBackend('account:asset-probe',name);
    const db=await OfflineSqliteDatabase.open({backend});opened.push(db);
    const repo=new StudyRepository(db);
    await repo.ensureBuiltinGameModules();
    const game=await repo.saveCustomGameModule({name:'Asset probe',description:'',supported_types:['multiple_choice'],installed:false,source_code:'export function renderGame() {}'});
    const original=await pngBytes('#149460');
    const revision=await db.replaceProjectAssets(game.id,null,[{path:'texture.png',bytes:original}],budget);
    check(revision,'Asset revision missing.');
    const reopened=await OfflineSqliteDatabase.open({backend});opened.push(reopened);
    const read=await reopened.readProjectAssets(game.id,budget);
    check(read?.revision===revision.revision && read.assets[0].bytes.every((v,i)=>v===original[i]),'Asset roundtrip mismatch.');
    const other=await OfflineSqliteDatabase.open({backend:new IndexedDbPersistenceBackend('account:asset-other',name)});opened.push(other);
    check(new StudyRepository(other).listGameModules().every(m=>m.id!==game.id),'Other account received project.');
    let rejected=false;
    try {new StudyRepository(reopened).exportFullBackup();} catch {rejected=true;}
    check(rejected,'Incomplete legacy export not rejected.');
    const idb=await new Promise<IDBDatabase>((resolve,reject)=>{
      const req=indexedDB.open(name,LIBRARY_IDB_VERSION);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
    try {
      await new Promise<void>((resolve,reject)=>{
        const tx=idb.transaction('database','readwrite');
        tx.oncomplete=()=>reject(Error('Expected abort.'));
        tx.onabort=()=>resolve();
        const store=tx.objectStore('database');
        store.delete('account:asset-probe');
        const req=store.delete(['game-assets','account:asset-probe',game.id]);
        req.onsuccess=()=>tx.abort();
      });
    } finally {idb.close();}
    check((await reopened.readProjectAssets(game.id,budget))?.revision===revision.revision,'Abort lost binary revision.');
    await reopened.replaceProjectAssets(game.id,revision.revision,[],budget);
    check(await reopened.readProjectAssets(game.id,budget)===null,'Asset removal failed.');
    check(new StudyRepository(reopened).exportFullBackup().game_modules?.some(m=>m.id===game.id),'Legacy export did not recover.');
    log('PASS: coordinated application asset records and SQLite references reopen, preserve account isolation, survive abort and remove together.');
  } finally {for(const db of opened.reverse())db.close();await deleteExperimentDatabase(name);}
}

async function verifyAssetLibraryBackup() {
  const name=SQLITE_VERIFICATION_DB_PREFIX+crypto.randomUUID();
  const opened:OfflineSqliteDatabase[]=[];
  const limits={maxJsonBytes:1000000,maxProjects:4,maxAssets:8,maxAssetBytes:32768,project:budget};
  try {
    const source=await OfflineSqliteDatabase.open({backend:new IndexedDbPersistenceBackend('account:backup-source',name)});opened.push(source);
    const targetBackend=new IndexedDbPersistenceBackend('account:backup-target',name);
    const target=await OfflineSqliteDatabase.open({backend:targetBackend});opened.push(target);
    const src=new StudyRepository(source),dst=new StudyRepository(target);
    await src.ensureBuiltinGameModules();await dst.ensureBuiltinGameModules();
    const add=async(repo:StudyRepository,db:OfflineSqliteDatabase,label:string,color:string)=>{
      const module=await repo.saveCustomGameModule({name:label,description:'',supported_types:['multiple_choice'],installed:false,source_code:'export function renderGame() {}'});
      const bytes=await pngBytes(color);
      await db.replaceProjectAssets(module.id,null,[{path:'texture.png',bytes}],budget);
      return {module,bytes};
    };
    const a=await add(src,source,'First','#149460'),b=await add(src,source,'Second','#3050b0');
    const old=await add(dst,target,'Old','#995522');
    const raw=await src.exportAssetLibraryBackupJson(limits);
    await dst.restoreAssetLibraryBackupJson(raw,limits);
    const reopened=await OfflineSqliteDatabase.open({backend:targetBackend});opened.push(reopened);
    for(const item of [a,b]){
      const read=await reopened.readProjectAssets(item.module.id,budget);
      check(read&&read.assets[0].bytes.length===item.bytes.length&&read.assets[0].bytes.every((v,i)=>v===item.bytes[i]),'Backup bytes changed.');
    }
    check(!new StudyRepository(reopened).listGameModules().some(m=>m.id===old.module.id),'Old project retained.');
    const before=await reopened.readProjectAssets(a.module.id,budget);
    const corrupt=JSON.parse(raw);corrupt.game_assets[0].entries[0].sha256='0'.repeat(64);
    let rejected=false;
    try{await new StudyRepository(reopened).restoreAssetLibraryBackupJson(JSON.stringify(corrupt),limits);}catch{rejected=true;}
    check(rejected&&(await reopened.readProjectAssets(a.module.id,budget))?.revision===before?.revision,'Damaged backup modified the library.');
    check((await source.readProjectAssets(a.module.id,budget))!==null,'Source account changed.');
    log('PASS: version 2 multi-project library backup restores exact assets, removes old references and rejects corruption.');
  } finally {for(const db of opened.reverse())db.close();await deleteExperimentDatabase(name);}
}

// Shared synthetic fixture controls. Only the WebDriver loop can acknowledge
// quota overrides; neither helper is included in the production application.
async function requestControlledQuota(request:'limit'|'reset'){
  const marker=document.documentElement.dataset;
  marker.p05Quota=request;
  const deadline=Date.now()+10000;
  while(marker.p05Quota!==request+'-ack'){
    if(Date.now()>deadline)throw Error('CDP quota control not acknowledged.');
    await new Promise(r=>setTimeout(r,50));
  }
}
async function createQuotaProbePng():Promise<Uint8Array>{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=192;
  const ctx=canvas.getContext('2d');check(ctx,'Quota PNG canvas unavailable.');
  const image=ctx.createImageData(192,192);
  for(let i=0;i<image.data.length;i+=4){image.data[i]=Math.random()*256;image.data[i+1]=Math.random()*256;image.data[i+2]=Math.random()*256;image.data[i+3]=255;}
  ctx.putImageData(image,0,0);
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(v=>v?resolve(v):reject(Error('Quota PNG encode failed.')),'image/png'));
  const replacement=new Uint8Array(await blob.arrayBuffer());
  check(replacement.length>65536&&replacement.length<256*1024,'Quota PNG fixture outside intended bounds.');
  return replacement;
}

async function verifyControlledQuotaFailure(){
  const name=SQLITE_VERIFICATION_DB_PREFIX+crypto.randomUUID();
  const backend=new IndexedDbPersistenceBackend('account:quota-probe',name);
  const db=await OfflineSqliteDatabase.open({backend});
  let reopened:OfflineSqliteDatabase|undefined;
  const repo=new StudyRepository(db);
  const marker=document.documentElement.dataset;
  try{
    await repo.ensureBuiltinGameModules();
    const input={name:'Quota baseline',description:'',framework:'vanilla' as const,supported_types:['multiple_choice' as const],installed:false,source_code:'export function renderGame() {}'};
    const first=await pngBytes('#149460');
    const saved=await repo.saveCustomGameModuleWithAssets(input,{expected:null,inputs:[{path:'texture.png',bytes:first}],budget:LIBRARY_BACKUP_LIMITS.project,backupLimits:LIBRARY_BACKUP_LIMITS});
    const expected=repo.getProjectAssetSaveToken(saved.module.id);
    const baseline=await backend.loadBytes();
    check(expected&&baseline&&saved.revision,'Quota baseline missing.');
    const replacement=await createQuotaProbePng();
    let error:unknown;
    await requestControlledQuota('limit');
    try{
      // Chromium IndexedDB caches available bucket space for up to 30 seconds.
      // Leave the origin idle past that window so the next write consults quota.
      await new Promise(resolve=>setTimeout(resolve,32000));
      await repo.saveCustomGameModuleWithAssets({...input,id:saved.module.id,name:'Quota replacement'},{expected,inputs:[{path:'texture.png',bytes:replacement}],budget:LIBRARY_BACKUP_LIMITS.project,backupLimits:LIBRARY_BACKUP_LIMITS});
    }catch(e){error=e;}
    finally{await requestControlledQuota('reset');}
    check(error instanceof DOMException&&error.name==='QuotaExceededError','Expected real IndexedDB QuotaExceededError, got '+String(error));
    const durable=await backend.loadBytes();
    check(durable?.length===baseline.length&&durable.every((v,i)=>v===baseline[i]),'Quota failure altered durable SQLite.');
    const prior=await db.readProjectAssets(saved.module.id,LIBRARY_BACKUP_LIMITS.project);
    check(repo.listGameModules().find(m=>m.id===saved.module.id)?.name===input.name&&prior?.revision===saved.revision.revision&&prior.assets[0].bytes.every((v,i)=>v===first[i]),'Quota failure published partial source/asset changes.');
    reopened=await OfflineSqliteDatabase.open({backend});
    const fresh=new StudyRepository(reopened);
    const read=await fresh.readSavedProjectAssets(saved.module.id,LIBRARY_BACKUP_LIMITS.project);
    check(read.module.name===input.name&&read.revision?.revision===saved.revision.revision,'Quota failure did not reopen baseline.');
    await fresh.saveCustomGameModuleWithAssets({...input,id:saved.module.id,name:'Quota replacement'},{expected:read.token,inputs:[{path:'texture.png',bytes:replacement}],budget:LIBRARY_BACKUP_LIMITS.project,backupLimits:LIBRARY_BACKUP_LIMITS});
    check(fresh.listGameModules().find(m=>m.id===saved.module.id)?.name==='Quota replacement','Save retry after quota reset failed.');
    log('PASS: controlled Chrome quota failure rejects real IndexedDB write, preserves exact SQLite and PNG revision, reopens and retries.');
  }finally{delete marker.p05Quota;reopened?.close();db.close();await deleteExperimentDatabase(name);}
}

async function verifyCoordinatedProjectSave() {
  const name=SQLITE_VERIFICATION_DB_PREFIX+crypto.randomUUID();
  const opened:OfflineSqliteDatabase[]=[];
  try {
    // Seed a genuine version 1 record/store, then upgrade through the real backend.
    const memory=new MemoryPersistenceBackend();
    const seed=await OfflineSqliteDatabase.open({backend:memory});opened.push(seed);
    const bytes=await memory.loadBytes();check(bytes,'Missing seed bytes.');
    const legacy=await new Promise<IDBDatabase>((resolve,reject)=>{
      const req=indexedDB.open(name,1);
      req.onupgradeneeded=()=>req.result.createObjectStore('database');
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
    try {
      await new Promise<void>((resolve,reject)=>{
        const tx=legacy.transaction('database','readwrite'),store=tx.objectStore('database');
        tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);
        store.put(bytes,'primary_db');store.put(bytes,'account:project-probe');store.put('probe','legacy_claimed');
      });
    } finally {legacy.close();}
    const backend=new IndexedDbPersistenceBackend('account:project-probe',name);
    const db=await OfflineSqliteDatabase.open({backend});opened.push(db);
    const original=await new IndexedDbPersistenceBackend('primary_db',name).loadBytes();
    check(original?.length===bytes.length&&original.every((v,i)=>v===bytes[i]),'Version upgrade changed legacy bytes.');
    const oldBlocked=await new Promise<boolean>((resolve,reject)=>{
      const req=indexedDB.open(name,1);
      req.onsuccess=()=>{req.result.close();resolve(false);};
      req.onerror=()=>resolve(req.error?.name==='VersionError');
      req.onblocked=()=>reject(Error('Unexpected blocked older-version open.'));
    });
    check(oldBlocked,'Old version 1 client could reopen library.');
    const v2Blocked=await new Promise<boolean>((resolve,reject)=>{
      const req=indexedDB.open(name,2);
      req.onsuccess=()=>{req.result.close();resolve(false);};
      req.onerror=()=>resolve(req.error?.name==='VersionError');
      req.onblocked=()=>reject(Error('Unexpected blocked older-version open.'));
    });
    check(v2Blocked,'Old version 2 client could reopen library.');
    const repo=new StudyRepository(db);await repo.ensureBuiltinGameModules();
    const input={name:'Source and asset probe',description:'',supported_types:['multiple_choice' as const],installed:false,source_code:'export function renderGame() {}'};
    const texture=await pngBytes('#149460');
    const saved=await repo.saveCustomGameModuleWithAssets(input,{expected:null,inputs:[{path:'texture.png',bytes:texture}],budget});
    const expected=repo.getProjectAssetSaveToken(saved.module.id);
    const nextTexture=await pngBytes('#3050b0');
    const next=await repo.saveCustomGameModuleWithAssets({...input,id:saved.module.id,name:'Updated source'},{expected,inputs:[{path:'texture.png',bytes:nextTexture}],budget});
    let stale=false;
    try{await repo.saveCustomGameModuleWithAssets({...input,id:saved.module.id},{expected,inputs:[],budget});}catch(e){stale=e instanceof LocalLibraryConflictError;}
    check(stale,'Stale project save was accepted.');
    const reopened=await OfflineSqliteDatabase.open({backend});opened.push(reopened);
    check(new StudyRepository(reopened).listGameModules().find(m=>m.id===saved.module.id)?.name==='Updated source','Coordinated source did not reopen.');
    const read=await reopened.readProjectAssets(saved.module.id,budget);
    check(read?.revision===next.revision?.revision&&read?.assets[0].bytes.length===nextTexture.length&&read?.assets[0].bytes.every((v,i)=>v===nextTexture[i]),'Coordinated asset revision did not reopen.');
    log('PASS: additive IndexedDB version barrier preserves legacy bytes, rejects v1/v2 reopen and coordinates source/asset saves.');
  } finally {for(const db of opened.reverse())db.close();await deleteExperimentDatabase(name);}
}

async function verifyV2BinaryMigration(){
  const name=SQLITE_VERIFICATION_DB_PREFIX+crypto.randomUUID();
  const opened:OfflineSqliteDatabase[]=[];
  try{
    const memory=new MemoryPersistenceBackend();
    const seed=await OfflineSqliteDatabase.open({backend:memory});opened.push(seed);
    const repo=new StudyRepository(seed);await repo.ensureBuiltinGameModules();
    const texture=await pngBytes('#149460');
    const saved=await repo.saveCustomGameModuleWithAssets({name:'Existing v2 PNG project',description:'',supported_types:['multiple_choice'],installed:false,source_code:'export function renderGame() {}'},{expected:null,inputs:[{path:'texture.png',bytes:texture}],budget});
    const snapshot=await memory.loadBytes();check(snapshot&&saved.revision,'Missing v2 fixture data.');
    const legacy=await new Promise<IDBDatabase>((resolve,reject)=>{
      const req=indexedDB.open(name,2);req.onupgradeneeded=()=>req.result.createObjectStore('database');
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
    try{
      await new Promise<void>((resolve,reject)=>{
        const tx=legacy.transaction('database','readwrite'),store=tx.objectStore('database');
        tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);
        store.put(snapshot,'account:v2-owner');store.put(snapshot,'primary_db');
        store.put(saved.revision,['game-assets','account:v2-owner',saved.module.id]);
        store.put('v2-owner','legacy_claimed');
      });
    }finally{legacy.close();}
    const backend=new IndexedDbPersistenceBackend('account:v2-owner',name);
    const upgraded=await backend.loadBytes();
    check(upgraded?.length===snapshot.length&&upgraded.every((v,i)=>v===snapshot[i]),'v2 upgrade changed exact SQLite snapshot.');
    const db=await OfflineSqliteDatabase.open({backend});opened.push(db);
    const read=await db.readProjectAssets(saved.module.id,budget);
    check(read?.revision===saved.revision.revision&&read?.assets[0].descriptor.sha256===saved.revision.assets[0].descriptor.sha256&&read.assets[0].bytes.every((v,i)=>v===texture[i]),'v2 binary revision lost during upgrade.');
    const other=new IndexedDbPersistenceBackend('account:other-owner',name);
    check(await other.loadBytes()===null,'Upgrade copied data to another account.');
    const old=await new Promise<boolean>((resolve,reject)=>{
      const req=indexedDB.open(name,2);req.onsuccess=()=>{req.result.close();resolve(false);};
      req.onerror=()=>resolve(req.error?.name==='VersionError');req.onblocked=()=>reject(Error('Unexpected blocked v2 reopen.'));
    });
    check(old,'v2 client reopened upgraded binary library.');
    const current=await new Promise<IDBDatabase>((resolve,reject)=>{
      const req=indexedDB.open(name,LIBRARY_IDB_VERSION);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
    try{
      await new Promise<void>((resolve,reject)=>{
        const tx=current.transaction('database','readonly'),store=tx.objectStore('database');
        const claim=store.get('legacy_claimed'),primary=store.get('primary_db');
        tx.oncomplete=()=>{try{check(claim.result==='v2-owner'&&primary.result instanceof Uint8Array&&primary.result.length===snapshot.length&&primary.result.every((v:number,i:number)=>v===snapshot[i]),'Migration changed legacy claim or bytes.');resolve();}catch(e){reject(e);}};
        tx.onabort=()=>reject(tx.error);
      });
    }finally{current.close();}
    log('PASS: v2 binary IndexedDB migration preserves exact account snapshot, PNG revision, legacy claim and account isolation.');
  }finally{for(const db of opened.reverse())db.close();await deleteExperimentDatabase(name);}
}

async function verifyWebGl() {
  const item = CANONICAL_SEED_FIXTURE.items.find((i) => i.item_type === 'multiple_choice');
  check(item && item.item_type === 'multiple_choice', 'Sample item missing.');
  const sampleChoiceId = item.content.options[0].id;
  const prepared = prepareStandardStudyRuntime({module:createP05WebGlFixture(),item,purpose:'preview',checkMode:'review_at_end'});
  check(prepared.ok && prepared.prepared.transport === 'source_html', 'Fixture compilation failed.');
  const runtime = prepared.prepared;
  check(!runtime.context.allowPersistence, 'Preview unexpectedly permits persistence.');
  const session = createRuntimeMessageSession({context:runtime.context,item,initialPhase:'mounted'});
  const frame = document.createElement('iframe');
  frame.title = 'Disposable WebGL test stage';
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.referrerPolicy = 'no-referrer';
  frame.style.cssText = 'width:420px;height:300px';
  await new Promise<void>((resolve, reject) => {
    let initialDraw = '', resized = false, origin = false, csp = false, submission = false, disposal = false;
    let finished = false;
    const timeout = window.setTimeout(() => finish(new Error('Timed out waiting for actual browser checks; see reported events.')), 15000);
    function finish(error?: Error) {
      if (finished) return;
      finished = true;
      window.clearTimeout(timeout);
      window.removeEventListener('message', onMessage);
      session.dispose();
      frame.remove();
      if (error) reject(error); else resolve();
    }
    function onMessage(event: MessageEvent) {
      const decision = session.handleMessage({source:event.source,expectedSource:frame.contentWindow,data:event.data});
      if (!decision.accepted) return;
      if (decision.kind === 'error') { finish(new Error(decision.message)); return; }
      if (decision.kind === 'submit') {
        if (decision.answer.kind !== 'single_choice' || decision.answer.choiceId !== sampleChoiceId) {
          finish(new Error('Unexpected sample response.')); return;
        }
        submission = true;
      }
      if (decision.kind === 'console') {
        const value = decision.text;
        if (value.startsWith('P05_')) log(value);
        if (value.startsWith('P05_DRAW_OK:')) {
          if (!initialDraw) { initialDraw = value; frame.style.width = '250px'; }
          else if (value !== initialDraw) resized = true;
        }
        if (value === 'P05_OPAQUE_ORIGIN_OK') origin = true;
        if (value === 'P05_CSP_CONNECT_BLOCKED') csp = true;
        if (value === 'P05_CSP_UNEXPECTED_ALLOW' || value === 'P05_GPU_RELEASE_FAILED') { finish(new Error(value)); return; }
        if (value === 'P05_GPU_OBJECTS_RELEASED' && disposal) { finish(); return; }
      }
      if (initialDraw && resized && origin && csp && submission && !disposal) {
        disposal = true;
        frame.contentWindow?.postMessage({type:'P05_PROBE_DISPOSE'}, '*');
      }
    }
    // Register before mounting so immediate startup submissions are covered.
    window.addEventListener('message', onMessage);
    frame.addEventListener('load', () => session.markActive());
    frame.srcdoc = runtime.srcDoc;
    stage.appendChild(frame);
  });
  log('PASS: actual WebGL shader draw/pixel readback, resize, opaque origin, local connect-src denial, startup submission through P04 gate and explicit GPU-object deletion.');
}

async function verifyNativeTexturePreview() {
  const item=CANONICAL_SEED_FIXTURE.items.find(i=>i.item_type==='multiple_choice');
  check(item&&item.item_type==='multiple_choice','Sample item missing.');
  const choiceId=item.content.options[0].id;
  const module=createP05TextureFixture();
  const assets=await prepareCandidateAssetBytes([{path:'assets/texture.png',bytes:await pngBytes('#149460')}],[],budget);
  const bundle=await prepareNativeWebGlPreviewAssets(module,assets,{assets:budget,maxDimension:64,maxTotalPixels:4096,maxDocumentBytes:1024*1024});
  const host=document.createElement('div');stage.appendChild(host);
  const root=createRoot(host);
  try {
    await new Promise<void>((resolve,reject)=>{
      let pixel=false,cleanup=false,submitted=false,finished=false;
      const timeout=window.setTimeout(()=>finish(Error('Timed out waiting for actual shared renderer texture preview.')),15000);
      function finish(error?:Error){
        if(finished)return;finished=true;window.clearTimeout(timeout);
        if(error)reject(error);else resolve();
      }
      function complete(){if(pixel&&cleanup&&submitted)finish();}
      root.render(createElement(CustomIdeGameRunner,{
        module,item,purpose:'preview',checkMode:'review_at_end',disabled:false,nativeWebGlPreview:bundle,
        onSubmit:answer=>{
          if(answer.kind!=='single_choice'||answer.choiceId!==choiceId){finish(Error('Unexpected texture preview answer.'));return;}
          submitted=true;complete();
        },
        onRuntimeError:message=>finish(Error(message)),
        onConsoleMessage:entry=>{
          if(entry.text.startsWith('P05_TEXTURE_FAILED'))finish(Error(entry.text));
          if(entry.text==='P05_TEXTURE_PIXELS_OK')pixel=true;
          if(entry.text==='P05_TEXTURE_CLEANUP_OK')cleanup=true;
          complete();
        },
      }));
    });
    const frame=host.querySelector('iframe');
    check(frame?.getAttribute('sandbox')==='allow-scripts'&&frame.srcdoc.includes("connect-src 'none'"),'Shared texture preview lost the sandbox policy.');
  } finally {root.unmount();host.remove();}
  log('PASS: actual shared game renderer previews a validated local PNG WebGL texture, rejects missing assets, submits through host gate and deletes GPU objects.');
}

async function verifyDraftTextureEditor(){
  const name=SQLITE_VERIFICATION_DB_PREFIX+crypto.randomUUID();
  const backend=new IndexedDbPersistenceBackend('account:ide-texture-probe',name);
  const opened:OfflineSqliteDatabase[]=[];
  const db=await OfflineSqliteDatabase.open({backend});opened.push(db);
  const repo=new StudyRepository(db);await repo.ensureBuiltinGameModules();
  const fixture=createP05TextureFixture();
  const saved=await repo.saveCustomGameModule({name:fixture.name,description:'',framework:'vanilla',supported_types:['multiple_choice'],installed:false,source_code:fixture.source_code,files:fixture.files,entry_file:fixture.entry_file});
  const host=document.createElement('div');stage.appendChild(host);
  let renderError:unknown,root=createRoot(host,{onUncaughtError:error=>{renderError=error;}});
  const wait=async<T>(get:()=>T|undefined|null|false,reason:string):Promise<T>=>{
    const end=Date.now()+12000;
    while(Date.now()<end){if(renderError)throw renderError;const result=get();if(result)return result;await new Promise(r=>setTimeout(r,50));}
    throw Error(reason+' Visible controls: '+[...host.querySelectorAll('button')].map(b=>b.textContent?.trim()).filter(Boolean).slice(0,20).join(', '));
  };
  const findButton=(label:string)=>[...host.querySelectorAll('button')].find(b=>b.textContent?.trim()===label&&!b.disabled);
  const render=(repository:StudyRepository)=>{
    const props={integrationType:'standard_study' as const,modules:repository.listGameModules(),sets:[],repo:repository,onModulesChanged:()=>{root.render(createElement(GameModulesIdeView,{...props,modules:repository.listGameModules()}));},onOpenStudyConfigurator:()=>{}};
    root.render(createElement(GameModulesIdeView,props));
  };
  const edit=async()=>{(await wait(()=>findButton('Edit in IDE'),'IDE entry unavailable.')).click();return wait(()=>host.querySelector<HTMLInputElement>('input[aria-label="Choose PNG texture"]:not(:disabled)'),'Texture panel unavailable.');};
  const removeButton=()=>host.querySelector<HTMLButtonElement>('button[aria-label="Remove texture assets/texture.png"]:not(:disabled)');
  const save=async()=>{(await wait(()=>findButton('Save Module'),'Save action missing.')).click();};
  try{
    render(repo);let input=await edit();
    (await wait(()=>findButton('Run Stage'),'Run Stage unavailable.')).click();
    const add=async(color:string)=>{
      const bytes=await pngBytes(color),transfer=new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(bytes)],'original-upload.png',{type:'image/png'}));
      input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));return bytes;
    };
    const first=await add('#149460');
    await wait(removeButton,'Texture not listed.');
    check(!host.textContent?.includes('original-upload.png'),'Original local filename surfaced in UI.');
    await wait(()=>[...document.querySelectorAll('iframe')].find(frame=>frame.srcdoc.includes('StudyVerseAssets')),'Actual IDE did not mount local textures.');
    check(repo.listAssetBearingModuleIds().length===0,'Unsaved texture already persisted.');
    await save();
    await wait(()=>repo.listAssetBearingModuleIds().includes(saved.id)&&!input.disabled,'Persistent texture save failed.');
    let read=await repo.readSavedProjectAssets(saved.id,LIBRARY_BACKUP_LIMITS.project);
    check(read.revision?.assets[0].bytes.length===first.length&&read.revision.assets[0].bytes.every((v,k)=>v===first[k]),'Saved texture bytes mismatch.');
    const oldRevision=read.revision.revision;
    root.unmount();db.close();
    const reopened=await OfflineSqliteDatabase.open({backend});opened.push(reopened);
    const fresh=new StudyRepository(reopened);
    root=createRoot(host,{onUncaughtError:error=>{renderError=error;}});
    render(fresh);input=await edit();
    await wait(removeButton,'Saved texture not loaded into reopened IDE.');
    (await wait(()=>findButton('Run Stage'),'Reopened Run Stage unavailable.')).click();
    // Floating Live Test is rendered in a body portal, outside host.
    const autoControl=()=>document.querySelector<HTMLButtonElement>('button[title="Automatically reload stage when code changes"]');
    (await wait(()=>autoControl()?.getAttribute('aria-pressed')==='true'&&autoControl(),'Auto-Run control unavailable.')).click();
    await wait(()=>autoControl()?.getAttribute('aria-pressed')==='false','Manual mode unavailable.');
    const firstBase64=btoa(String.fromCharCode(...first));
    const frameWith=(data:string)=>[...document.querySelectorAll('iframe')].find(frame=>frame.srcdoc.includes('data:image/png;base64,'+data));
    await wait(()=>frameWith(firstBase64),'Manual stage missing original texture.');
    const replacement=await add('#3050b0');
    const replacementBase64=btoa(String.fromCharCode(...replacement));
    await wait(()=>!input.disabled&&removeButton(),'Replacement did not finish.');
    check(frameWith(firstBase64)&&!frameWith(replacementBase64),'Manual stage changed during texture import.');
    (await wait(()=>findButton('New Game Module'),'New game action missing.')).click();
    const dialog=await wait(()=>host.querySelector<HTMLDialogElement>('dialog[open]'),'Unsaved texture guard missing.');
    check([...dialog.querySelectorAll('button')].some(b=>b.textContent?.trim()==='Save and continue'&&!b.disabled),'Save and continue unavailable for asset draft.');
    [...dialog.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Cancel')!.click();
    await save();
    await wait(()=>fresh.getProjectAssetSaveToken(saved.id)?.assetRevision!==oldRevision&&!input.disabled,'Texture replacement save failed.');
    read=await fresh.readSavedProjectAssets(saved.id,LIBRARY_BACKUP_LIMITS.project);
    check(read.revision?.assets[0].bytes.length===replacement.length&&read.revision.assets[0].bytes.every((v,k)=>v===replacement[k]),'Replacement bytes mismatch.');
    check(frameWith(firstBase64)&&!frameWith(replacementBase64),'Save refreshed Manual stage.');
    (await wait(()=>findButton('Run Stage'),'Manual Run Stage missing.')).click();
    await wait(()=>frameWith(replacementBase64),'Manual Run Stage did not load replacement.');
    (await wait(removeButton,'Texture not retained on cancel.')).click();
    await wait(()=>!removeButton(),'Texture removal failed.');
    await save();
    await wait(()=>fresh.listAssetBearingModuleIds().length===0&&!input.disabled,'Saved texture removal failed.');
    check(JSON.parse(await exportLibraryBackupJson(fresh)).backup_version===1,'Asset-free project did not return to v1 backup.');
    check(frameWith(replacementBase64),'Saving removal changed Manual stage.');
    (await wait(()=>findButton('Run Stage'),'Manual Run Stage missing after removal.')).click();
    await wait(()=>!frameWith(replacementBase64),'Manual Run Stage retained removed texture.');
    // Simulate a slow file read, then discard the old draft. Restore the
    // original browser method even on failure; never patch production code.
    const originalRead=File.prototype.arrayBuffer;
    let release:()=>void=()=>{};
    const gate=new Promise<void>(resolve=>{release=resolve;});
    let started=false,finished=false;
    File.prototype.arrayBuffer=async function(){
      if(this.name==='delayed-probe.png'){started=true;await gate;const result=await originalRead.call(this);finished=true;return result;}
      return originalRead.call(this);
    };
    try{
      const transfer=new DataTransfer();transfer.items.add(new File([Uint8Array.from(first)],'delayed-probe.png',{type:'image/png'}));
      input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
      await wait(()=>started,'Delayed asset read did not start.');
      (await wait(()=>findButton('New Game Module'),'New game action missing.')).click();
      const discard=await wait(()=>host.querySelector<HTMLDialogElement>('dialog[open]'),'Discard confirmation missing.');
      const discardButton=[...discard.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Discard changes');check(discardButton,'Discard button missing.');discardButton.click();
      release();await wait(()=>finished,'Delayed read did not settle.');
      // Reopen the original project. A stale completion must not publish a
      // texture into the new wizard or mutate the saved project.
      await new Promise(r=>setTimeout(r,150));
      check(fresh.listAssetBearingModuleIds().length===0&&!host.querySelector('button[aria-label="Remove texture assets/texture.png"]'),'Discarded texture resurfaced.');
    }finally{release();File.prototype.arrayBuffer=originalRead;}
    // Remount the library with a persisted PNG to exercise actual deletion.
    const savedAgain=await fresh.saveCustomGameModuleWithAssets({id:saved.id,name:saved.name,description:'',framework:'vanilla',supported_types:['multiple_choice'],installed:false,source_code:fixture.source_code,files:fixture.files,entry_file:fixture.entry_file},{expected:fresh.getProjectAssetSaveToken(saved.id),inputs:[{path:'assets/texture.png',bytes:first}],budget:LIBRARY_BACKUP_LIMITS.project});
    root.unmount();root=createRoot(host,{onUncaughtError:error=>{renderError=error;}});render(fresh);
    const deleteButton=await wait(()=>host.querySelector<HTMLButtonElement>('button[aria-label="Delete '+savedAgain.module.name+'"]'),'Delete control missing.');
    deleteButton.click();
    let confirm=await wait(()=>host.querySelector<HTMLDialogElement>('dialog[open]'),'Delete confirmation missing.');
    const cancel=[...confirm.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Cancel');check(cancel,'Delete cancel missing.');cancel.click();
    await wait(()=>!host.querySelector('dialog[open]'),'Delete cancel did not close.');
    check(fresh.listAssetBearingModuleIds().includes(saved.id),'Cancel deleted asset project.');
    deleteButton.click();confirm=await wait(()=>host.querySelector<HTMLDialogElement>('dialog[open]'),'Second delete confirmation missing.');
    const accept=[...confirm.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Delete Module');check(accept,'Delete confirmation action missing.');accept.click();
    await wait(()=>!fresh.listGameModules().some(m=>m.id===saved.id),'Confirmed deletion failed.');
    const finalDb=await OfflineSqliteDatabase.open({backend});opened.push(finalDb);
    check(!new StudyRepository(finalDb).listAssetBearingModuleIds().includes(saved.id)&&!new StudyRepository(finalDb).listGameModules().some(m=>m.id===saved.id),'Deleted project reopened.');
    log('PASS: actual IDE persistent PNG import, save, reopen, replace, preview mount, dirty transition and removal.');
    log('PASS: Manual texture stage remains committed across save/removal, stale delayed import discarded, and actual deletion cancel/confirm persists.');
  }finally{root.unmount();host.remove();for(const connection of opened.reverse())connection.close();await deleteExperimentDatabase(name);}
}

async function verifyPublicBackupControls(){
  const name=SQLITE_VERIFICATION_DB_PREFIX+crypto.randomUUID();
  const opened:OfflineSqliteDatabase[]=[];
  const host=document.createElement('div');stage.appendChild(host);
  let renderError:unknown;const root=createRoot(host,{onUncaughtError:e=>{renderError=e;}});
  const wait=async<T>(get:()=>T|undefined|null|false,reason:string):Promise<T>=>{
    const end=Date.now()+10000;
    while(Date.now()<end){if(renderError)throw renderError;const result=get();if(result)return result;await new Promise(r=>setTimeout(r,40));}throw Error(reason);
  };
  try{
    const source=await OfflineSqliteDatabase.open({backend:new IndexedDbPersistenceBackend('account:public-source',name)});opened.push(source);
    const targetBackend=new IndexedDbPersistenceBackend('account:public-target',name);
    const target=await OfflineSqliteDatabase.open({backend:targetBackend});opened.push(target);
    const src=new StudyRepository(source),dst=new StudyRepository(target);
    await src.ensureBuiltinGameModules();await dst.ensureBuiltinGameModules();
    const legacy=await exportLibraryBackupJson(dst);
    const bytes=await pngBytes('#149460');
    const saved=await src.saveCustomGameModuleWithAssets({name:'Protected backup project',description:'',supported_types:['multiple_choice'],installed:false,source_code:'export function renderGame() {}'},{expected:null,inputs:[{path:'texture.png',bytes}],budget:LIBRARY_BACKUP_LIMITS.project});
    const raw=await exportLibraryBackupJson(src);
    let changes=0;
    root.render(createElement(SettingsView,{prefs:dst.getPreferences(),repo:dst,onSavePrefs:async()=>{},onLibraryChanged:()=>{changes++;}}));
    const input=await wait(()=>host.querySelector<HTMLInputElement>('input[aria-label="Restore from Backup JSON"]'),'Backup control unavailable.');
    const choose=(json:string)=>{const transfer=new DataTransfer();transfer.items.add(new File([json],'synthetic-backup.json',{type:'application/json'}));input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));};
    const openDialog=()=>wait(()=>host.querySelector<HTMLDialogElement>('dialog[open]'),'Restore confirmation missing.');
    const press=(dialog:HTMLDialogElement,label:string)=>{const b=[...dialog.querySelectorAll('button')].find(x=>x.textContent?.trim()===label);check(b,'Missing dialog button '+label);b.click();};
    choose(raw);let dialog=await openDialog();
    check(dialog.textContent?.includes('version 2')&&dialog.textContent?.includes('1 binary asset'),'Backup review missing asset summary.');
    check(Number(changes)===0&&dst.listAssetBearingModuleIds().length===0,'File selection mutated library.');
    press(dialog,'Cancel');await wait(()=>!host.querySelector('dialog[open]')&&!input.disabled,'Cancel did not unlock restore.');
    choose(raw);dialog=await openDialog();press(dialog,'Restore library');
    await wait(()=>changes===1&&!input.disabled,'Confirmed restore failed.');
    const reopened=await OfflineSqliteDatabase.open({backend:targetBackend});opened.push(reopened);
    const revision=await reopened.readProjectAssets(saved.module.id,LIBRARY_BACKUP_LIMITS.project);
    check(revision?.assets[0].bytes.length===bytes.length&&revision.assets[0].bytes.every((v,i)=>v===bytes[i]),'Restored PNG bytes mismatch.');
    const corrupt=JSON.parse(raw);corrupt.game_assets[0].entries[0].sha256='0'.repeat(64);
    choose(JSON.stringify(corrupt));
    await wait(()=>!input.disabled&&Boolean(host.textContent?.match(/integrity mismatch/i)),'Corrupt backup was not reported.');
    check(changes===1&&dst.listAssetBearingModuleIds()[0]===saved.module.id,'Corrupted backup changed saved data.');
    // Confirmed full v1 restore can undo the v2 import; older incomplete v1
    // remains rejected by the service.
    choose(legacy);dialog=await openDialog();press(dialog,'Restore library');
    await wait(()=>changes===2&&!input.disabled,'Confirmed v1 replacement failed.');
    check(dst.listAssetBearingModuleIds().length===0,'Previous asset refs not removed.');
    log('PASS: public Settings backup review, cancel, confirmed v2 restore, corrupt rejection and complete v1 replacement.');
  }finally{root.unmount();host.remove();for(const db of opened.reverse())db.close();await deleteExperimentDatabase(name);}
}


// Mixed local assets: real IndexedDB-backed SQLite save/reopen, actual Practice
// launch, v3 export/import and library restore. Uses only disposable data.
async function verifySessionMixedAssetLifecycle(){
  const name=SQLITE_VERIFICATION_DB_PREFIX+crypto.randomUUID();
  const backend=new IndexedDbPersistenceBackend('account:session-mixed-source',name);
  const targetBackend=new IndexedDbPersistenceBackend('account:session-mixed-restore',name);
  const opened:OfflineSqliteDatabase[]=[];
  const host=document.createElement('div');stage.append(host);
  let root=createRoot(host);
  const wait=async<T>(read:()=>T|undefined|null|false,label:string):Promise<T>=>{
    const deadline=Date.now()+12000;
    while(Date.now()<deadline){const v=read();if(v)return v;await new Promise(r=>setTimeout(r,30));}
    throw Error(label+' '+host.textContent?.slice(0,350));
  };
  const same=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
  const texture=await pngBytes('#149460');
  const doc={asset:{version:'2.0'},buffers:[{byteLength:36}],bufferViews:[{buffer:0,byteLength:36}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],nodes:[{mesh:0}],scenes:[{nodes:[0]}],scene:0};
  const json=new TextEncoder().encode(JSON.stringify(doc)),j=Math.ceil(json.length/4)*4;
  const model=new Uint8Array(28+j+36),v=new DataView(model.buffer);
  [0x46546c67,2,model.length,j,0x4e4f534a].forEach((n,i)=>v.setUint32(i*4,n,true));model.fill(32,20,20+j);model.set(json,20);v.setUint32(20+j,36,true);v.setUint32(24+j,0x004e4942,true);
  [-.8,-.8,0,.8,-.8,0,0,.8,0].forEach((n,i)=>v.setFloat32(28+j+i*4,n,true));
  const source=`export function renderSession(ctx){
    let disposed=false,latest=null,identity=Math.random();
    const api=window.StudyVerseAssets,paths=api.list();
    const emit=(type,fields={})=>parent.postMessage({type,identity,...fields},'*');
    if(paths.length!==2||!api.has('assets/color.png')||!api.has('assets/mesh.glb')||api.has('../mesh.glb'))throw Error('Unexpected asset scope');
    let denied=false;try{api.getGlbBytes('assets/color.png');}catch{denied=true;}if(!denied)throw Error('Media gate missing');
    const bytes=api.getGlbBytes('assets/mesh.glb');bytes[0]=0;if(api.getGlbBytes('assets/mesh.glb')[0]!==103)throw Error('Mutable asset store');
    const positions=api.getModelData('assets/mesh.glb').meshes[0].primitives[0].attributes.POSITION;
    if(positions.length!==9||Math.abs(positions[0]+.8)>.001)throw Error('Decoded model mismatch');
    const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;ctx.container.append(canvas);
    const g=canvas.getContext('webgl2',{preserveDrawingBuffer:true});if(!g)throw Error('WebGL2 missing');
    const compile=(kind,code)=>{const s=g.createShader(kind);g.shaderSource(s,code);g.compileShader(s);if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error('Probe shader');return s;};
    const vs=compile(g.VERTEX_SHADER,'#version 300 es\\nin vec3 a;void main(){gl_Position=vec4(a,1.);}');
    const fs=compile(g.FRAGMENT_SHADER,'#version 300 es\\nprecision mediump float;out vec4 color;uniform vec4 tint;void main(){color=tint;}');
    const program=g.createProgram();g.attachShader(program,vs);g.attachShader(program,fs);g.linkProgram(program);if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error('Probe link');
    const buffer=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,buffer);g.bufferData(g.ARRAY_BUFFER,positions,g.STATIC_DRAW);
    g.useProgram(program);const loc=g.getAttribLocation(program,'a');g.enableVertexAttribArray(loc);g.vertexAttribPointer(loc,3,g.FLOAT,false,0,0);
    const image=new Image();image.onload=()=>{if(disposed)return;const tex=document.createElement('canvas');tex.width=tex.height=1;const c=tex.getContext('2d');c.drawImage(image,0,0);const rgba=c.getImageData(0,0,1,1).data;g.viewport(0,0,32,32);g.clearColor(0,0,0,1);g.clear(g.COLOR_BUFFER_BIT);g.uniform4fv(g.getUniformLocation(program,'tint'),Array.from(rgba,x=>x/255));g.drawArrays(g.TRIANGLES,0,3);const pixel=new Uint8Array(4);g.readPixels(16,16,1,1,g.RGBA,g.UNSIGNED_BYTE,pixel);emit('P06_MIXED_ASSET_RENDER',{green:pixel[1],width:image.naturalWidth,paths,ok:g.getError()===g.NO_ERROR});};image.onerror=()=>{throw Error('Local PNG decode failed');};image.src=api.getImageUrl('assets/color.png');
    const unsub=ctx.subscribe(state=>{latest=state;emit('P06_MIXED_ASSET_STATE',{state});});
    const receive=e=>{if(e.source!==parent||!latest)return;if(e.data?.type==='P06_MIXED_ASSET_ANSWER')ctx.submit({kind:'flashcard',reviewed:true},latest.revision);if(e.data?.type==='P06_MIXED_ASSET_FINISH')ctx.requestFinish(latest.revision);};
    window.addEventListener('message',receive);
    return ()=>{disposed=true;unsub();window.removeEventListener('message',receive);image.onload=null;image.onerror=null;g.deleteBuffer(buffer);g.deleteProgram(program);g.deleteShader(vs);g.deleteShader(fs);canvas.remove();emit('P06_MIXED_ASSET_CLEANUP');};
  }`;
  const events:Array<{type:string;identity:number;green?:number;width?:number;ok?:boolean;state?:{answeredCount:number;encounter?:{eligible:boolean}}}>=[]; 
  const listener=(e:MessageEvent)=>{if(e.origin==='null'&&e.source===host.querySelector('iframe')?.contentWindow&&e.data?.type?.startsWith('P06_MIXED_ASSET_'))events.push(e.data);};
  window.addEventListener('message',listener);
  try{
    const db=await OfflineSqliteDatabase.open({backend});opened.push(db);
    const repo=new StudyRepository(db);await repo.ensureBuiltinGameModules();
    const flash=CANONICAL_SEED_FIXTURE.items.find(i=>i.item_type==='flashcard')!;
    const set=await repo.createStudySet({title:'Mixed asset disposable study',items:[flash]});
    const input={name:'Mixed asset fixture',description:'',game_type:'study_session' as const,framework:'vanilla' as const,supported_types:['flashcard' as const],installed:false,source_code:source};
    const inputs=[{path:'assets/color.png',bytes:texture},{path:'assets/mesh.glb',bytes:model}];
    const saved=await repo.saveSessionSourceProjectWithAssets(input,{expected:null,inputs});
    check(saved.revision?.assets.length===2&&!saved.module.installed,'Atomic mixed asset save missing');
    // Exercise the actual mixed source/asset transaction, not only Standard PNG.
    // The original inputs are restored before the existing pixel assertions.
    if(new URLSearchParams(location.search).get('quota')==='1'){
      const expected=repo.getProjectAssetSaveToken(saved.module.id),baseline=await backend.loadBytes();
      check(expected&&baseline,'Mixed quota baseline missing');
      const replacement=await createQuotaProbePng();
      const changedInputs=[{path:'assets/color.png',bytes:replacement},{path:'assets/mesh.glb',bytes:model}];
      const changedInput={...input,id:saved.module.id,name:'Mixed quota replacement'};
      let failure:unknown;
      await requestControlledQuota('limit');
      try{
        await new Promise(resolve=>setTimeout(resolve,32000));
        await repo.saveSessionSourceProjectWithAssets(changedInput,{expected,inputs:changedInputs});
      }catch(error){failure=error;}
      finally{await requestControlledQuota('reset');}
      check(failure instanceof DOMException&&failure.name==='QuotaExceededError','Expected mixed IndexedDB quota failure, got '+String(failure));
      const durable=await backend.loadBytes();
      check(durable&&same(durable,baseline),'Mixed quota failure changed durable SQLite');
      const prior=await repo.readSavedProjectAssets(saved.module.id,SESSION_ASSET_LIMITS.assets);
      check(prior.module.name===input.name&&!prior.module.installed&&prior.revision?.revision===saved.revision.revision,'Mixed quota failure published source or revision');
      for(const asset of inputs)check(prior.revision!.assets.some(a=>a.descriptor.path===asset.path&&same(a.bytes,asset.bytes)),'Mixed quota failure changed asset bytes');
      const retryDb=await OfflineSqliteDatabase.open({backend});opened.push(retryDb);
      const retryRepo=new StudyRepository(retryDb);
      const retryRead=await retryRepo.readSavedProjectAssets(saved.module.id,SESSION_ASSET_LIMITS.assets);
      check(retryRead.module.name===input.name&&retryRead.revision?.revision===saved.revision.revision,'Mixed quota failure did not reopen baseline');
      for(const asset of inputs)check(retryRead.revision!.assets.some(a=>a.descriptor.path===asset.path&&same(a.bytes,asset.bytes)),'Mixed quota reopen changed bytes');
      const retried=await retryRepo.saveSessionSourceProjectWithAssets(changedInput,{expected:retryRead.token,inputs:changedInputs});
      check(retried.module.name===changedInput.name&&retried.revision?.assets.length===2,'Mixed quota retry failed');
      for(const asset of changedInputs)check(retried.revision!.assets.some(a=>a.descriptor.path===asset.path&&same(a.bytes,asset.bytes)),'Mixed quota retry bytes mismatch');
      const retryBaseline=await backend.loadBytes();
      let stale:unknown;
      try{await retryRepo.saveSessionSourceProjectWithAssets({...input,id:saved.module.id,name:'Stale mixed overwrite'},{expected:retryRead.token,inputs});}catch(error){stale=error;}
      check(stale instanceof LocalLibraryConflictError,'Stale mixed revision was not rejected');
      const afterStale=await backend.loadBytes();
      check(retryBaseline&&afterStale&&same(retryBaseline,afterStale),'Stale mixed revision changed durable SQLite');
      const restored=await retryRepo.saveSessionSourceProjectWithAssets({...input,id:saved.module.id},{expected:retryRepo.getProjectAssetSaveToken(saved.module.id),inputs});
      check(restored.revision?.assets.length===2,'Mixed fixture restoration failed');
      retryDb.close();opened.pop();
      db.close();opened.pop();
      log('PASS: controlled mixed PNG/GLB quota failure preserves exact source and assets, reopens, retries and rejects stale revision.');
      delete document.documentElement.dataset.p05Quota;
    }
    const installDb=new URLSearchParams(location.search).get('quota')==='1'?await OfflineSqliteDatabase.open({backend}):db;
    if(installDb!==db)opened.push(installDb);
    const installRepo=installDb===db?repo:new StudyRepository(installDb);
    const installed=await installRepo.setSessionSourceProjectInstalled(installRepo.getProjectAssetSaveToken(saved.module.id)!,true);
    check(installed.installed,'Mixed project installation missing');
    installDb.close();opened.pop();
    const reopened=await OfflineSqliteDatabase.open({backend});opened.push(reopened);
    const fresh=new StudyRepository(reopened);
    const loaded=await fresh.readSavedProjectAssets(installed.id,SESSION_ASSET_LIMITS.assets);
    check(loaded.module.installed&&loaded.revision?.assets.length===2,'Mixed revision did not reopen');
    for(const asset of inputs)check(loaded.revision!.assets.some(a=>a.descriptor.path===asset.path&&same(a.bytes,asset.bytes)),'Mixed bytes changed on reopen');
    const raw=await buildSavedSessionRunnableApp(loaded.module,loaded.revision!.assets);
    const parsed=parseSessionRunnableApp(raw);
    check(parsed.manifest.version===3&&parsed.assets?.length===2,'Mixed runnable v3 missing');
    const imported=await fresh.saveSessionRunnableProject(raw);
    check(!imported.installed,'Imported asset runnable installed without consent');
    const compiled=await fresh.setSessionRunnableProjectInstalled(fresh.getProjectAssetSaveToken(imported.id)!,true);
    const backup=await exportLibraryBackupJson(fresh);
    const target=await OfflineSqliteDatabase.open({backend:targetBackend});opened.push(target);
    const restored=new StudyRepository(target);
    await restoreReviewedLibraryBackup(restored,await prepareLibraryBackup(backup));
    const recovered=await restored.readSavedProjectAssets(installed.id,SESSION_ASSET_LIMITS.assets);
    check(!recovered.module.installed&&!restored.getSavedSessionProject(compiled.id)?.installed,'Restored install flags were not reset');
    for(const asset of inputs)check(recovered.revision?.assets.some(a=>a.descriptor.path===asset.path&&same(a.bytes,asset.bytes)),'Restored asset bytes changed');
    for(const module of [loaded.module,compiled]){
      events.length=0;let recorded=0;
      const config:PracticeLaunchConfig={mode:'custom',queue:set.items.map(item=>({queueKey:item.id,studySetId:set.id,studySetTitle:set.title,item,moduleId:'standard',included:true})),shuffle:false,layout:'one_at_a_time',itemsPerPage:1,checkMode:'after_answering',encounterMode:'completion',timerEnabled:false,timerSeconds:60,sessionModuleId:module.id};
      root.render(createElement(SessionPracticeLaunchView,{config,modules:[module],prefs:fresh.getPreferences(),repo:fresh,sessionEnabled:true,onExit:()=>{},onSessionRecorded:()=>{recorded++;},onRestartStandard:()=>{throw Error('Unexpected fallback');}}));
      const frame=await wait(()=>host.querySelector('iframe'),'Mixed asset Practice frame missing');
      frame.scrollIntoView({block:'center'});
      await wait(()=>events.some(e=>e.type==='P06_MIXED_ASSET_RENDER'&&e.ok&&e.green===148&&e.width===1),'Decoded PNG and GLB did not render');
      await wait(()=>events.some(e=>e.type==='P06_MIXED_ASSET_STATE'),'Practice state missing');
      check(frame.getAttribute('sandbox')==='allow-scripts'&&frame.contentDocument===null,'Mixed guest isolation missing');
      frame.contentWindow?.postMessage({type:'P06_MIXED_ASSET_ANSWER'},'*');
      await wait(()=>events.some(e=>e.state?.answeredCount===1&&e.state.encounter?.eligible),'Trusted response missing');
      frame.contentWindow?.postMessage({type:'P06_MIXED_ASSET_FINISH'},'*');
      const dialog=await wait(()=>host.querySelector<HTMLDialogElement>('dialog[open]:not(.session-immersive-dialog)'),'Trusted finish confirmation missing');
      const finish=await wait(()=>[...dialog.querySelectorAll('button')].find(b=>!b.disabled&&b.textContent?.trim()==='Finish & Review'),'Finish action missing');finish.click();
      await wait(()=>recorded===1,'Practice recording missing');
      check(new Set(events.map(e=>e.identity)).size===1,'Mixed guest remounted');
      root.unmount();root=createRoot(host);
    }
    log('PASS: mixed PNG/GLB Session save/install, IndexedDB reopen, actual WebGL model pixels in source and v3 Practice, trusted grading, backup restore.');
  }finally{window.removeEventListener('message',listener);root.unmount();host.remove();for(const db of opened.reverse())db.close();await deleteExperimentDatabase(name);}
}

async function verifySavedTexturePractice(){
  const name=SQLITE_VERIFICATION_DB_PREFIX+crypto.randomUUID();
  const backend=new IndexedDbPersistenceBackend('account:practice-texture-probe',name);
  const opened:OfflineSqliteDatabase[]=[];
  const host=document.createElement('div');stage.appendChild(host);
  let renderError:unknown;
  let root=createRoot(host,{onUncaughtError:e=>{renderError=e;}});
  const wait=async<T>(get:()=>T|undefined|null|false,reason:string):Promise<T>=>{
    const end=Date.now()+12000;
    while(Date.now()<end){if(renderError)throw renderError;const result=get();if(result)return result;await new Promise(r=>setTimeout(r,40));}
    throw Error(reason+' Visible text: '+host.textContent?.slice(0,500));
  };
  try{
    const seed=await OfflineSqliteDatabase.open({backend});opened.push(seed);
    const repo=new StudyRepository(seed);await repo.ensureBuiltinGameModules();
    const item=CANONICAL_SEED_FIXTURE.items.find(i=>i.item_type==='multiple_choice');
    check(item&&item.item_type==='multiple_choice','Practice sample missing.');
    const set=await repo.createStudySet({title:'Disposable texture practice',items:[item]});
    const fixture=createP05TextureFixture();
    const input={name:fixture.name,description:'',framework:'vanilla' as const,supported_types:['multiple_choice' as const],installed:false,source_code:fixture.source_code,files:fixture.files,entry_file:fixture.entry_file};
    const saved=await repo.saveCustomGameModuleWithAssets(input,{expected:null,inputs:[{path:'assets/texture.png',bytes:await pngBytes('#149460')}],budget:LIBRARY_BACKUP_LIMITS.project});
    const invalidBytes=new Uint8Array(33);
    invalidBytes.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);
    const invalid=await repo.saveCustomGameModuleWithAssets({...input,name:'Invalid texture test'},{expected:null,inputs:[{path:'assets/texture.png',bytes:invalidBytes}],budget:LIBRARY_BACKUP_LIMITS.project});
    // Install the real saved project through the same library UI used by
    // developers. Invalid PNG installation must fail through the repository.
    let rejected=false;
    try{await repo.setGameModuleInstalled(invalid.module.id,true);}catch{rejected=true;}
    check(rejected&&!repo.listGameModules().find(m=>m.id===invalid.module.id)?.installed,'Invalid texture was installed.');
    const renderLibrary=()=>{
      const props={integrationType:'standard_study' as const,modules:repo.listGameModules(),sets:[],repo,onModulesChanged:()=>{root.render(createElement(GameModulesIdeView,{...props,modules:repo.listGameModules()}));},onOpenStudyConfigurator:()=>{}};
      root.render(createElement(GameModulesIdeView,props));
    };
    renderLibrary();
    const install=await wait(()=>[...host.querySelectorAll('button')].find(b=>b.textContent?.trim().startsWith('Install into')&&b.closest('article')?.textContent?.includes(saved.module.name)),'Saved asset install action missing.');
    install.click();
    await wait(()=>repo.listGameModules().find(m=>m.id===saved.module.id)?.installed,'Validated installation failed.');
    const backup=await exportLibraryBackupJson(repo);
    const envelope=JSON.parse(backup);
    check(envelope.backup_version===2&&envelope.library.game_modules.find((m:{id:string})=>m.id===saved.module.id)?.installed===false,'Binary backup did not reset device-local install flag.');
    check(repo.listGameModules().find(m=>m.id===saved.module.id)?.installed,'Backup export changed current installation.');
    root.unmount();root=createRoot(host,{onUncaughtError:e=>{renderError=e;}});
    // Seed only the invalid flag to simulate a previously installed project
    // whose saved texture fails decoding. No public bypass exists.
    await seed.runInTransaction(db=>{db.run('UPDATE game_modules SET installed=1 WHERE id=?',[invalid.module.id]);});
    seed.close();
    const db=await OfflineSqliteDatabase.open({backend});opened.push(db);
    const fresh=new StudyRepository(db);
    let recorded=0;
    const countAttempts=()=>Number(db.raw.exec('SELECT COUNT(*) FROM study_attempts')[0].values[0][0]);
    const render=(moduleId:string)=>{
      const config:PracticeLaunchConfig={mode:'standard_practice',queue:[{queueKey:set.id+'::'+set.items[0].id,studySetId:set.id,studySetTitle:set.title,item:set.items[0],included:true,moduleId}],shuffle:false,layout:'one_at_a_time',itemsPerPage:1,checkMode:'review_at_end',timerEnabled:false,timerSeconds:120};
      root.render(createElement(PracticePlayerView,{config,modules:fresh.listGameModules(),prefs:{...fresh.getPreferences(),sound_enabled:false},repo:fresh,onExit:()=>{},onSessionRecorded:()=>{recorded++;}}));
    };
    render(saved.module.id);
    const frame=await wait(()=>host.querySelector<HTMLIFrameElement>('iframe'),'Practice texture iframe did not mount.');
    check(frame.getAttribute('sandbox')==='allow-scripts'&&frame.srcdoc.includes('StudyVerseAssets')&&frame.srcdoc.includes("connect-src 'none'")&&!frame.srcdoc.includes('"answer_key"'),'Practice asset runtime lost isolation.');
    const review=await wait(()=>host.querySelector<HTMLElement>('[role="dialog"][aria-label="Continue studying"]'),'Texture game did not submit through host.');
    check(!review.textContent?.includes('Expected answer:')&&!review.textContent?.includes('Incorrect')&&countAttempts()===0,'Deferred answer result leaked or was recorded before finish.');
    const finish=[...review.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Finish & Review');check(finish,'Finish action unavailable.');finish.click();
    await wait(()=>recorded===1&&countAttempts()===1,'Host did not persist completed Practice session.');
    const attempt=db.raw.exec('SELECT is_correct,score,user_response_json FROM study_attempts')[0]?.values[0];
    check(attempt&&Number(attempt[0])===0&&Number(attempt[1])===0&&JSON.parse(String(attempt[2])).choiceId===item.content.options[0].id,'Host grading did not record the actual fixture answer.');
    root.unmount();root=createRoot(host,{onUncaughtError:e=>{renderError=e;}});
    render(invalid.module.id);
    await wait(()=>host.textContent?.includes('Unable to open saved game'),'Invalid texture did not fail closed.');
    check(!host.querySelector('iframe'),'Invalid asset fell back silently to incomplete game.');
    const fallback=[...host.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Switch to Study Standard');check(fallback,'Explicit fallback unavailable.');fallback.click();
    await wait(()=>host.textContent?.includes(item.content.question)&&!host.querySelector('iframe'),'Study Standard fallback did not open.');
    check(countAttempts()===1,'Failed texture launch recorded an attempt.');
    // Verify a confirmed version 2 restore retains exact binary bytes but
    // requires local installation, including incoming true flags.
    root.unmount();root=createRoot(host,{onUncaughtError:e=>{renderError=e;}});
    envelope.library.game_modules.find((m:{id:string})=>m.id===saved.module.id).installed=true;
    await fresh.restoreAssetLibraryBackupJson(JSON.stringify(envelope),LIBRARY_BACKUP_LIMITS);
    check(!fresh.listGameModules().find(m=>m.id===saved.module.id)?.installed,'Restore enabled a binary project without local validation.');
    const restored=await fresh.readSavedProjectAssets(saved.module.id,LIBRARY_BACKUP_LIMITS.project);
    check(restored.revision?.assets[0].descriptor.sha256===saved.revision?.assets[0].descriptor.sha256,'Restore changed texture digest.');
    await fresh.setGameModuleInstalled(saved.module.id,true);
    await fresh.setGameModuleInstalled(saved.module.id,false);
    check(!fresh.listGameModules().find(m=>m.id===saved.module.id)?.installed,'Uninstall failed.');
    log('PASS: actual Practice player opens saved PNG WebGL assets, defers host grading, records one result and offers explicit fallback for invalid assets.');
    log('PASS: validated saved PNG installation via module library, invalid install rejection, v2 backup and restore reset, reinstall and uninstall.');
  }finally{root.unmount();host.remove();for(const db of opened.reverse())db.close();await deleteExperimentDatabase(name);}
}

async function verifyRunnableTextureDistribution(engine?:'three'|'babylon'){
  const label=engine==='babylon'?'Babylon.js':'Three.js';
  const engineMarker=engine==='babylon'?'StudyVerseBabylonModule':'StudyVerseThreeModule';
  const drawMarker=engine==='babylon'?'P05_BABYLON_DRAW:':'P05_THREE_DRAW:';
  const name=SQLITE_VERIFICATION_DB_PREFIX+crypto.randomUUID();
  const opened:OfflineSqliteDatabase[]=[];
  const host=document.createElement('div');stage.appendChild(host);
  let renderError:unknown,root=createRoot(host,{onUncaughtError:e=>{renderError=e;}});
  const wait=async<T>(get:()=>T|undefined|null|false,reason:string):Promise<T>=>{
    const end=Date.now()+12000;
    while(Date.now()<end){if(renderError)throw renderError;const result=get();if(result)return result;await new Promise(r=>setTimeout(r,40));}
    throw Error(reason+' Visible text: '+host.textContent?.slice(0,500));
  };
  let captured:Promise<string>|undefined;
  const intercept=(event:MouseEvent)=>{
    const a=event.target;
    if(a instanceof HTMLAnchorElement&&a.download.endsWith('.studyverse-app.html')&&a.href.startsWith('blob:')){
      event.preventDefault();
      captured=fetch(a.href).then(response=>response.text());
    }
  };
  document.addEventListener('click',intercept,true);
  try{
    const db=await OfflineSqliteDatabase.open({backend:new IndexedDbPersistenceBackend('account:runnable-source',name)});opened.push(db);
    const repo=new StudyRepository(db);await repo.ensureBuiltinGameModules();
    const item=CANONICAL_SEED_FIXTURE.items.find(i=>i.item_type==='multiple_choice');
    check(item&&item.item_type==='multiple_choice','Runnable sample missing.');
    const set=await repo.createStudySet({title:'Disposable runnable practice',items:[item]});
    const fixture=engine==='three'?createP05ThreeTextureFixture():engine==='babylon'?createP05BabylonTextureFixture():createP05TextureFixture();
    const source=await repo.saveCustomGameModuleWithAssets({name:fixture.name,description:'',framework:'vanilla',supported_types:['multiple_choice'],installed:false,source_code:fixture.source_code,files:fixture.files,entry_file:fixture.entry_file},{expected:null,inputs:[{path:'assets/texture.png',bytes:await pngBytes('#149460')}],budget:LIBRARY_BACKUP_LIMITS.project,backupLimits:LIBRARY_BACKUP_LIMITS});
    const renderLibrary=()=>{
      const props={integrationType:'standard_study' as const,modules:repo.listGameModules(),sets:[],repo,onModulesChanged:()=>{root.render(createElement(GameModulesIdeView,{...props,modules:repo.listGameModules()}));},onOpenStudyConfigurator:()=>{}};
      root.render(createElement(GameModulesIdeView,props));
    };
    if(engine){
      await repo.setGameModuleInstalled(source.module.id,true);
      const savedSet=repo.getStudySetWithItems(set.id);check(savedSet,'Three.js sample set missing.');
      const config:PracticeLaunchConfig={mode:'standard_practice',queue:[{queueKey:set.id+'::'+savedSet.items[0].id,studySetId:set.id,studySetTitle:set.title,item:savedSet.items[0],included:true,moduleId:source.module.id}],shuffle:false,layout:'one_at_a_time',itemsPerPage:1,checkMode:'review_at_end',timerEnabled:false,timerSeconds:120};
      root.render(createElement(PracticePlayerView,{config,modules:repo.listGameModules(),prefs:{...repo.getPreferences(),sound_enabled:false},repo,onExit:()=>{},onSessionRecorded:()=>{}}));
      const frame=await wait(()=>host.querySelector<HTMLIFrameElement>('iframe'),'Saved Three.js did not launch.');
      check(frame.srcdoc.includes(engineMarker),'Saved source omitted engine.');
      await wait(()=>host.querySelector('[role="dialog"][aria-label="Continue studying"]'),'Saved Three.js did not submit.');
      root.unmount();root=createRoot(host,{onUncaughtError:e=>{renderError=e;}});
      renderLibrary();
      const edit=await wait(()=>[...host.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Edit in IDE'&&b.closest('article')?.textContent?.includes(source.module.name)),'Three.js editor unavailable.');edit.click();
      await wait(()=>[...document.querySelectorAll<HTMLIFrameElement>('iframe')].find(frame=>frame.srcdoc.includes(engineMarker)),label+' Live Test did not mount.');
      await wait(()=>document.body.textContent?.includes(drawMarker),label+' Live Test did not render.');
      root.unmount();root=createRoot(host,{onUncaughtError:e=>{renderError=e;}});
    }
    renderLibrary();
    const download=await wait(()=>[...host.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Download App'&&b.closest('article')?.textContent?.includes(source.module.name)),'PNG Download App unavailable.');
    download.click();
    await wait(()=>captured!==undefined,'Download did not produce HTML.');
    const html=await captured!;
    check(html.includes('STUDYVERSE_PNG_ASSETS_START')&&html.includes(source.revision!.assets[0].descriptor.sha256),'Export omitted texture data.');
    if(engine)check(html.includes(engineMarker),'Export omitted local engine.');
    const input=await wait(()=>[...host.querySelectorAll<HTMLInputElement>('input[type=file]')].find(el=>el.accept.includes('.html')),'Runnable import unavailable.');
    const choose=(raw:string)=>{
      const transfer=new DataTransfer();transfer.items.add(new File([raw],'synthetic-runnable.studyverse-app.html',{type:'text/html'}));
      input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
    };
    choose(html.replace(source.revision!.assets[0].descriptor.sha256,'0'.repeat(64)));
    await wait(()=>host.textContent?.includes('integrity mismatch'),'Corrupt runnable asset not rejected.');
    check(!repo.listGameModules().some(m=>m.is_compiled_app),'Corrupt runnable was installed.');
    choose(html);
    const installed=await wait(()=>repo.listGameModules().find(m=>m.is_compiled_app&&m.installed),'Runnable import did not install.');
    check(installed.id!==source.module.id&&installed.compiled_html===html,'Runnable did not preserve exact HTML in a separate copy.');
    check(repo.listAssetBearingModuleIds().length===1,'Compiled copy acquired incorrect editable asset references.');
    const raw=await exportLibraryBackupJson(repo);
    const targetBackend=new IndexedDbPersistenceBackend('account:runnable-target',name);
    const target=await OfflineSqliteDatabase.open({backend:targetBackend});opened.push(target);
    const dst=new StudyRepository(target);
    await restoreReviewedLibraryBackup(dst,await prepareLibraryBackup(raw));
    check(dst.listGameModules().find(m=>m.id===installed.id)?.compiled_html===html,'Restored runnable HTML differs.');
    const token=dst.getProjectAssetSaveToken(source.module.id);check(token,'Source missing from backup.');
    await dst.deleteCustomGameModuleWithAssets(token);
    const v1=await exportLibraryBackupJson(dst);
    check(JSON.parse(v1).backup_version===1,'Compiled-only binary HTML should remain v1 compatible.');
    await restoreReviewedLibraryBackup(dst,await prepareLibraryBackup(v1));
    const reopened=await OfflineSqliteDatabase.open({backend:targetBackend});opened.push(reopened);
    const fresh=new StudyRepository(reopened);
    const restored= fresh.listStudySets().find(s=>s.id===set.id);check(restored,'Restored study set missing.');
    const restoredSet=fresh.getStudySetWithItems(restored.id);check(restoredSet,'Restored items missing.');
    root.unmount();root=createRoot(host,{onUncaughtError:e=>{renderError=e;}});
    let recorded=0;
    const config:PracticeLaunchConfig={mode:'standard_practice',queue:[{queueKey:set.id+'::'+restoredSet.items[0].id,studySetId:set.id,studySetTitle:set.title,item:restoredSet.items[0],included:true,moduleId:installed.id}],shuffle:false,layout:'one_at_a_time',itemsPerPage:1,checkMode:'review_at_end',timerEnabled:false,timerSeconds:120};
    root.render(createElement(PracticePlayerView,{config,modules:fresh.listGameModules(),prefs:{...fresh.getPreferences(),sound_enabled:false},repo:fresh,onExit:()=>{},onSessionRecorded:()=>{recorded++;}}));
    const frame=await wait(()=>host.querySelector<HTMLIFrameElement>('iframe'),'Imported runnable did not launch.');
    check(frame.getAttribute('sandbox')==='allow-scripts'&&frame.srcdoc.includes('STUDYVERSE_PNG_ASSETS_START')&&frame.srcdoc.includes("connect-src 'none'")&&!frame.srcdoc.includes('"answer_key"'),'Imported runnable lost isolation.');
    const dialog=await wait(()=>host.querySelector<HTMLElement>('[role="dialog"][aria-label="Continue studying"]'),'Imported texture fixture did not submit.');
    const finish=[...dialog.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Finish & Review');check(finish,'Finish unavailable.');finish.click();
    await wait(()=>recorded===1,'Imported runnable result not persisted.');
    const attempt=reopened.raw.exec('SELECT is_correct,score,user_response_json FROM study_attempts')[0]?.values[0];
    check(attempt&&Number(attempt[0])===0&&Number(attempt[1])===0&&JSON.parse(String(attempt[2])).choiceId===item.content.options[0].id,'Compiled game host grading mismatch.');
    log('PASS: actual library PNG runnable download payload, corrupt import rejection, separate installed compiled copy, v2/v1 backup roundtrip and Practice host grading.');
    // Preserve the original game identity, not a second imported copy.
    await repo.setGameModuleInstalled(source.module.id,true);
    root.unmount();root=createRoot(host,{onUncaughtError:e=>{renderError=e;}});
    renderLibrary();
    const codeButton=await wait(()=>[...host.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Delete Code'&&b.closest('article')?.textContent?.includes(source.module.name)),'Delete Code unavailable.');
    codeButton.click();
    const confirm=await wait(()=>[...host.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find(b=>b.textContent?.trim()==='Delete Code & Keep App'),'Keep App confirmation missing.');
    const cancel=[...confirm.closest('dialog')!.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Cancel');check(cancel,'Cancel missing.');cancel.click();
    await wait(()=>!host.querySelector('dialog[open]'),'Cancel did not close dialog.');
    check(repo.getProjectAssetSaveToken(source.module.id)?.assetRevision===source.revision!.revision,'Cancel removed saved assets.');
    codeButton.click();
    (await wait(()=>[...host.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find(b=>b.textContent?.trim()==='Delete Code & Keep App'),'Keep App confirmation missing.')).click();
    const converted=await wait(()=>repo.listGameModules().find(m=>m.id===source.module.id&&m.is_compiled_app),'Source conversion did not complete.');
    check(converted.installed&&converted.source_code===''&&!converted.files&&converted.compiled_html?.includes(source.revision!.assets[0].descriptor.sha256),'Conversion lost installation or texture.');
    check(!repo.listAssetBearingModuleIds().includes(source.module.id),'Separate binary reference retained.');
    const rawRow=db.raw.exec('SELECT source_code,files_json,entry_file FROM game_modules WHERE id=?',[source.module.id])[0]?.values[0];
    check(rawRow&&rawRow[0]===''&&rawRow[1]===null&&rawRow[2]===null,'Editable database fields retained.');
    const reopenedSource=await OfflineSqliteDatabase.open({backend:new IndexedDbPersistenceBackend('account:runnable-source',name)});opened.push(reopenedSource);
    const retainedRepo=new StudyRepository(reopenedSource);
    check(retainedRepo.listGameModules().find(m=>m.id===source.module.id)?.compiled_html===converted.compiled_html,'Converted app did not survive reopen.');
    check(JSON.parse(await exportLibraryBackupJson(retainedRepo)).backup_version===1,'Compiled-only library did not return to v1 backup.');
    await wait(()=>[...host.querySelectorAll('article')].some(a=>a.textContent?.includes(source.module.name)&&a.textContent?.includes('Compiled App (Runnable)')&&!a.textContent?.includes('Edit in IDE')),'Compiled card did not replace source card.');
    root.unmount();root=createRoot(host,{onUncaughtError:e=>{renderError=e;}});
    let retainedRecorded=0;
    root.render(createElement(PracticePlayerView,{config:{...config,queue:config.queue.map(q=>({...q,moduleId:source.module.id}))},modules:retainedRepo.listGameModules(),prefs:{...retainedRepo.getPreferences(),sound_enabled:false},repo:retainedRepo,onExit:()=>{},onSessionRecorded:()=>{retainedRecorded++;}}));
    const retainedDialog=await wait(()=>host.querySelector<HTMLElement>('[role="dialog"][aria-label="Continue studying"]'),'Retained game did not submit.');
    const retainedFinish=[...retainedDialog.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Finish & Review');check(retainedFinish,'Finish unavailable.');retainedFinish.click();
    await wait(()=>retainedRecorded===1,'Retained game result not persisted.');
    log('PASS: Delete Code confirmation/cancel, same-ID PNG runnable conversion, exact reopen, v1 backup and retained Practice gameplay.');
    if(engine){check(converted.compiled_html?.includes(engineMarker),'Delete Code omitted '+label+'.');log('PASS: '+label+' saved source install, Practice, IDE Live Test, Download App, import, backup and Delete Code / Keep App.');}
  }finally{document.removeEventListener('click',intercept,true);root.unmount();host.remove();for(const db of opened.reverse())db.close();await deleteExperimentDatabase(name);}
}

async function verifyLocalEngineStarterAuthoring(engine:'three'|'babylon'){
  const label=engine==='babylon'?'Babylon.js':'Three.js';
  const engineMarker=engine==='babylon'?'StudyVerseBabylonModule':'StudyVerseThreeModule';
  const name=SQLITE_VERIFICATION_DB_PREFIX+crypto.randomUUID();
  const db=await OfflineSqliteDatabase.open({backend:new IndexedDbPersistenceBackend('account:three-starter',name)});
  const repo=new StudyRepository(db);await repo.ensureBuiltinGameModules();
  const host=document.createElement('div');stage.appendChild(host);
  let error:unknown;
  const root=createRoot(host,{onUncaughtError:e=>{error=e;}});
  const wait=async<T>(get:()=>T|undefined|null|false,reason:string):Promise<T>=>{
    const until=Date.now()+12000;
    while(Date.now()<until){if(error)throw error;const value=get();if(value)return value;await new Promise(r=>setTimeout(r,40));}
    throw Error(reason+' '+host.textContent?.slice(0,500));
  };
  const button=(label:string)=>[...host.querySelectorAll('button')].find(b=>!b.disabled&&b.textContent?.trim().startsWith(label));
  const click=async(label:string)=>(await wait(()=>button(label),label+' unavailable.')).click();
  try{
    const render=()=>root.render(createElement(GameModulesIdeView,{integrationType:'standard_study',modules:repo.listGameModules(),sets:[],repo,onModulesChanged:render,onOpenStudyConfigurator:()=>{}}));
    render();
    await click('Create Game in IDE');
    await click('Next: Select Study Item Support');
    await click('Next: Code & Live Test');
    await click('Use '+label+' Starter');
    const frame=await wait(()=>[...document.querySelectorAll<HTMLIFrameElement>('iframe')].find(f=>f.srcdoc.includes(engineMarker)),'Starter stage did not mount.');
    check(frame.srcdoc.includes('renderStudyControls')&&frame.srcdoc.includes(engine==='three'?'WebGLRenderer':'CreatePlane'),'Starter lost study controls or graphics.');
    await click('Save Module');
    const saved=await wait(()=>repo.listGameModules().find(m=>!m.is_builtin),'Starter did not save.');
    check(!saved.installed&&!repo.listAssetBearingModuleIds().includes(saved.id),'Source-only starter was installed without validation or acquired assets.');
    await repo.setGameModuleInstalled(saved.id,true);
    check(repo.listGameModules().find(m=>m.id===saved.id)?.installed,'Source-only Three.js install failed.');
    log('PASS: actual '+label+' Starter action, source-only save and validated installation.');
  }finally{root.unmount();host.remove();db.close();await deleteExperimentDatabase(name);}
}

async function run() {
  button.disabled = true;
  report.textContent = '';
  let failures = 0;
  try {
    if (!import.meta.env.DEV) throw new Error('This verification page is development-only.');
    log('Browser: ' + navigator.userAgent);
    log('Secure context: ' + String(globalThis.isSecureContext));
    log('OPFS API available: ' + String(typeof navigator.storage?.getDirectory === 'function'));
    // Estimate is informational, not a production budget or a quota stress test.
    if (navigator.storage?.estimate) {
      try {
        const estimate = await navigator.storage.estimate();
        log('Origin storage estimate (bytes; informational): ' + JSON.stringify({usage:estimate.usage,quota:estimate.quota}));
      } catch { log('Storage estimate unavailable.'); }
    }
    for (const [name, action] of [['Storage', verifyStorage], ['Atomic workspace', verifyAtomicWorkspace], ['Live persistence path', verifyLivePersistencePath], ['Coordinated assets', verifyCoordinatedAssets], ['Asset library backup', verifyAssetLibraryBackup], ['Coordinated project save', verifyCoordinatedProjectSave], ['V2 binary migration',verifyV2BinaryMigration], ['WebGL', verifyWebGl], ['Native texture preview', verifyNativeTexturePreview], ['Draft texture editor',verifyDraftTextureEditor], ['Public backup controls',verifyPublicBackupControls], ['Saved texture Practice',verifySavedTexturePractice], ['PNG runnable distribution',()=>verifyRunnableTextureDistribution()], ['Three.js game lifecycle',()=>verifyRunnableTextureDistribution('three')], ['Three.js starter authoring',()=>verifyLocalEngineStarterAuthoring('three')], ['Babylon.js game lifecycle',()=>verifyRunnableTextureDistribution('babylon')], ['Babylon.js starter authoring',()=>verifyLocalEngineStarterAuthoring('babylon')], ['Three.js isolated fixture',async()=>{await verifyThreeFixture(stage,await pngBytes('#149460'),budget);log('PASS: shared compiler Three.js textured WebGL 2 source and compiled runnable, resize, missing texture rejection, opaque origin, connect-src denial, host submission and explicit resource disposal.');}]] as const) {
      try { await action(); }
      catch (error) { failures++; log('FAIL: ' + name + ': ' + (error instanceof Error ? error.message : String(error))); }
    }
    {
      try{await verifyBabylonFixture(stage,await pngBytes('#149460'),budget);log('PASS: shared compiler Babylon.js textured WebGL 2 source and compiled runnable, resize, missing texture rejection, opaque origin, connect-src denial, host submission and explicit disposal.');}
      catch(error){failures++;log('FAIL: Babylon.js candidate: '+(error instanceof Error?error.message:String(error)));}
    }
    try{await verifyPersistentSessionFixture(stage);log('PASS: P06 persistent session sandbox across both grading modes and native, Three.js and Babylon.js engines; navigation, isolation, stale revision, trusted completion and cleanup.');}
    catch(error){failures++;log('FAIL: P06 session sandbox: '+(error instanceof Error?error.message:String(error)));}
    try{await verifySessionPracticeFixture(stage);log('PASS: P06 Practice host confirmation, persistent frame, edit replacement, deferred feedback and real SQLite failed-save retry with one session record.');}
    catch(error){failures++;log('FAIL: P06 Practice host: '+(error instanceof Error?error.message:String(error)));}
    try{await verifySessionPracticeFixture(stage,true,'review_at_end');await verifySessionPracticeFixture(stage,true,'after_answering');log('PASS: P06 saved compiled Practice in both grading modes, actual library queue, opaque guest, persistent frame, edit/retry and SQLite recording.');}
    catch(error){failures++;log('FAIL: P06 compiled Practice: '+(error instanceof Error?error.message:String(error)));}
    try{await verifySessionMixedAssetLifecycle();}
    catch(error){failures++;log('FAIL: P06 mixed Session asset lifecycle: '+(error instanceof Error?error.message:String(error)));}
    try{await verifyContinuousStarterFixture(stage);log('PASS: P06 generated starter controls in Completion and Mastery across four frameworks, trusted continuation and finish.');}
    catch(error){failures++;log('FAIL: P06 continuous starter: '+(error instanceof Error?error.message:String(error)));}
    try{await verifySessionAuthoringFixture(stage);log('PASS: P06 shared authoring picker, session starter, disposable mixed-type Live Test and persistent navigation; real CSS viewport sizing, rotation, custom clamp, floating/minimize/expanded/dock without remount.');}
    catch(error){failures++;log('FAIL: P06 authoring: '+(error instanceof Error?error.message:String(error)));}
    try{await verifySharedSessionIdeRoute(stage);log('PASS: P06 shared public IDE route, header, stepper, File Explorer create/duplicate/rename/delete, Quick Open, search shortcut, bounded preview console and recovery, dirty navigation, save/install and Standard isolation.');}
    catch(error){failures++;log('FAIL: P06 shared IDE route: '+(error instanceof Error?error.message:String(error)));}
    try{await verifySessionDistributionFixture(stage);log('PASS: P06 shared session library source export, bounded import, compiled install/uninstall and trusted re-export.');}
    catch(error){failures++;log('FAIL: P06 session distribution: '+(error instanceof Error?error.message:String(error)));}
    try{await verifySessionSetupFixture(stage);log('PASS: P06 session-level setup compatibility, queue/layout changes, installed saved launch and stale installation rejection.');}
    catch(error){failures++;log('FAIL: P06 session setup: '+(error instanceof Error?error.message:String(error)));}
    try{await verifySessionSetupFixture(stage,true);log('PASS: P06 compiled session selection, queue/layout compatibility and stale installation rejection.');}
    catch(error){failures++;log('FAIL: P06 compiled setup: '+(error instanceof Error?error.message:String(error)));}
    try{await verifyReactSessionFixture(stage);log('PASS: P06 React session candidate retains root and hooks, grades in both modes, rejects stale revisions and cleans up effects.');}
    catch(error){failures++;log('FAIL: P06 React session candidate: '+(error instanceof Error?error.message:String(error)));}
    try{await verifyCanvasSessionFixture(stage);log('PASS: P06 Canvas 2D session candidate persists canvas, draws pixels, resizes, handles pointer/keyboard input and cleans up in both modes.');}
    catch(error){failures++;log('FAIL: P06 Canvas session candidate: '+(error instanceof Error?error.message:String(error)));}
    try{await verifyElementSessionFixture(stage);log('PASS: P06 Web Components session candidate persists element and Shadow DOM, retains local state, rejects stale revisions and disconnects in both modes.');}
    catch(error){failures++;log('FAIL: P06 Web Components session candidate: '+(error instanceof Error?error.message:String(error)));}
    try{await verifyRunnableSessionFixture(stage);log('PASS: P06 standalone session candidate across four frameworks, nested isolation, persistent navigation, trusted finish and Play Again.');}
    catch(error){failures++;log('FAIL: P06 standalone session candidate: '+(error instanceof Error?error.message:String(error)));}
    try{await verifySessionSourceConversionFixture(stage);log('PASS: P06 four-framework atomic source conversion, exact rollback, same-ID persistence, retained guest startup and backup restore.');}
    catch(error){failures++;log('FAIL: P06 session source conversion: '+(error instanceof Error?error.message:String(error)));}
    try{const metrics=await verifyAdventureRuntimeFixture(stage);log('P07 PERFORMANCE '+JSON.stringify(metrics));log('PASS: P07 four-framework source and compiled Adventure runtime, standalone startup, seven-type host activities, receipt recovery, IndexedDB reopen and v3 restore.');}
    catch(error){failures++;log('FAIL: P07 Adventure runtime: '+(error instanceof Error?error.message:String(error)));}
    if(new URLSearchParams(location.search).get('quota')==='1'){
      try{await verifyControlledQuotaFailure();}catch(error){failures++;log('FAIL: controlled quota: '+(error instanceof Error?error.message:String(error)));}
    }
    log(failures === 0 ? 'All development browser checks passed.' : String(failures) + ' development browser checks failed.');
    log('Still required: quota failure under controlled conditions, browser restart, real authenticated/offline production app, device benchmarks, full built-PWA engine and asset restart acceptance.');
  } catch (error) {
    log('FAIL: ' + (error instanceof Error ? error.message : String(error)));
  } finally { button.disabled = false; }
}

button.addEventListener('click', () => { void run(); });
