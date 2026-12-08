import type {ActivityCompletionReceipt,FullLibraryBackup,StoredGameModuleRecord} from '../../types/study';
import {assertAdventureRunnableRecord} from './adventureRunnableImport';
import {assertIndependentRunnableRecord} from './independentRunnableImport';
import type {GameSaveRecord} from './gameSaveTypes';
import {encodeGameSaveState,GAME_SAVE_LIMITS,normalizeGameSaveScope,normalizeSaveStateVersion,utf8ByteLength} from './gameSaveCodec';
import {isAdventureFrameworkSupported,isAdventureEntryPath,isAdventureSourcePath} from './adventureFrameworkPolicy';
import {validateAdventureSupportedTypes} from './adventureAuthoring';
import {isIndependentFrameworkSupported,isIndependentEntryPath,isIndependentSourcePath} from './independentFrameworkPolicy';
import {validateIndependentSupportedTypes} from './independentAuthoring';
import {normalizeFilePath,validateProjectFiles} from '../multiFileBundler';
import {assertBackupJsonSize,decodeAssetLibraryBackup,uninstalledAssetBackupLibrary,type AssetBackupProject,type AssetLibraryBackupLimits,type RestoredAssetProject} from './assetLibraryBackup';

export const SAVE_BACKUP_RECEIPT_LIMITS=Object.freeze({count:4096,bytes:512*1024});
export interface SaveLibraryRecords{
  readonly game_saves:readonly GameSaveRecord[];
  readonly activity_receipts:readonly ActivityCompletionReceipt[];
}
export interface SaveLibraryBackup extends SaveLibraryRecords{
  readonly backup_version:3;
  readonly app:'StudyVerse Offline';
  readonly library:FullLibraryBackup;
  readonly game_assets:readonly AssetBackupProject[];
}
export interface DecodedSaveLibraryBackup extends SaveLibraryRecords{
  readonly library:FullLibraryBackup;
  readonly projects:readonly RestoredAssetProject[];
}
function exact(v:unknown,keys:readonly string[]):v is Record<string,unknown>{
  return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
}
const id=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=512&&v.trim()===v;
const date=(v:unknown):v is string=>typeof v==='string'&&v.length<=64&&Number.isFinite(Date.parse(v));
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;

/** Adventure source and compiled record validation, without executing guest code. */
export function assertAdventureBackupModule(module:StoredGameModuleRecord):void{
  if(module.game_type!=='study_adventure')return;
  if(module.is_compiled_app){assertAdventureRunnableRecord(module);return;}
  if(!id(module.id)||module.id==='standard'||module.is_builtin||module.is_compiled_app||module.compiled_html!==undefined||module.portable_package!==undefined||
      !isAdventureFrameworkSupported(module.framework)||!module.files?.length||!module.entry_file||!isAdventureEntryPath(module.framework,module.entry_file)||!module.source_code.trim())throw Error('Invalid or unsupported Adventure source backup.');
  normalizeSaveStateVersion(module.state_version??1);
  validateAdventureSupportedTypes(module.supported_types);
  const seen=new Set<string>();
  for(const file of module.files){
    if(!file.path||normalizeFilePath(file.path)!==file.path||seen.has(file.path.toLowerCase())||!isAdventureSourcePath(module.framework,file.path))throw Error('Invalid Adventure source path.');
    seen.add(file.path.toLowerCase());
  }
  if(module.files.find(f=>f.path===module.entry_file)?.content!==module.source_code||
     validateProjectFiles(module.framework,module.files,module.entry_file,false,false).some(d=>d.severity==='error'))throw Error('Invalid Adventure source backup entry or diagnostics.');
}

/** Independent game source and compiled record validation, without executing guest code. */
export function assertIndependentBackupModule(module:StoredGameModuleRecord):void{
  if(module.game_type!=='independent')return;
  if(module.is_compiled_app){assertIndependentRunnableRecord(module);return;}
  if(!id(module.id)||module.id==='standard'||module.is_builtin||module.is_compiled_app||module.compiled_html!==undefined||module.portable_package!==undefined||
      !isIndependentFrameworkSupported(module.framework)||!module.files?.length||!module.entry_file||!isIndependentEntryPath(module.framework,module.entry_file)||!module.source_code.trim())throw Error('Invalid or unsupported Independent game source backup.');
  normalizeSaveStateVersion(module.state_version??1);
  validateIndependentSupportedTypes(module.supported_types);
  const seen=new Set<string>();
  for(const file of module.files){
    if(!file.path||normalizeFilePath(file.path)!==file.path||seen.has(file.path.toLowerCase())||!isIndependentSourcePath(module.framework,file.path))throw Error('Invalid Independent game source path.');
    seen.add(file.path.toLowerCase());
  }
  if(module.files.find(f=>f.path===module.entry_file)?.content!==module.source_code||
     validateProjectFiles(module.framework,module.files,module.entry_file,false,false).some(d=>d.severity==='error'))throw Error('Invalid Independent game source backup entry or diagnostics.');
}

export function validateSaveLibraryRecords(library:FullLibraryBackup,saves:unknown,receipts:unknown):SaveLibraryRecords{
  if(!library.game_modules?.length||!Array.isArray(saves)||!Array.isArray(receipts)||saves.length>GAME_SAVE_LIMITS.maxSavesPerAccount||receipts.length>SAVE_BACKUP_RECEIPT_LIMITS.count)throw Error('Invalid complete save library or record count.');
  const modules=new Map(library.game_modules.map(m=>[m.id,m]));
  if(modules.size!==library.game_modules.length)throw Error('Duplicate module in save backup.');
  for(const m of modules.values()){
    if(m.game_type==='independent')assertIndependentBackupModule(m);
    if(m.game_type==='study_adventure')assertAdventureBackupModule(m);
  }
  const game_saves:GameSaveRecord[]=[],activity_receipts:ActivityCompletionReceipt[]=[];
  const saveIds=new Set<string>(),receiptIds=new Set<string>(),sessionIds=new Set<string>();
  let saveBytes=0,receiptBytes=0;
  for(const value of saves){
    if(!exact(value,['moduleId','integrationType','stateVersion','revision','state','createdAt','updatedAt'])||!id(value.moduleId)||!integer(value.revision,1,Number.MAX_SAFE_INTEGER)||!date(value.createdAt)||!date(value.updatedAt)||Date.parse(value.updatedAt)<Date.parse(value.createdAt)||saveIds.has(value.moduleId))throw Error('Invalid or duplicate game save.');
    const scope=normalizeGameSaveScope(value.moduleId,value.integrationType),mod=modules.get(scope.moduleId);
    if(!mod||mod.is_builtin||mod.game_type!==scope.integrationType)throw Error('Orphaned or mismatched game save.');
    // An older schema version is legitimate after source edits: preserve it,
    // but launch eligibility must refuse incompatible Continue.
    const stateVersion=normalizeSaveStateVersion(value.stateVersion);
    const encoded=encodeGameSaveState(value.state);
    if(!encoded.ok)throw Error(encoded.error);
    saveBytes+=encoded.byteLength;
    if(saveBytes>GAME_SAVE_LIMITS.maxAccountBytes)throw Error('Game save byte budget exceeded.');
    saveIds.add(scope.moduleId);
    game_saves.push({...scope,stateVersion,revision:value.revision,state:encoded.cloned,createdAt:value.createdAt,updatedAt:value.updatedAt});
  }
  const history=new Map(library.study_sessions.map(s=>[s.id,s]));
  for(const value of receipts){
    if(!exact(value,['activityId','moduleId','integrationType','sessionId','completionFingerprint','completedAt','acknowledgedAt','summary'])||
       !id(value.activityId)||!id(value.moduleId)||!id(value.sessionId)||!id(value.completionFingerprint)||value.integrationType!=='study_adventure'||modules.get(value.moduleId)?.game_type!=='study_adventure'||
       !date(value.completedAt)||!(value.acknowledgedAt===null||date(value.acknowledgedAt)&&Date.parse(value.acknowledgedAt)>=Date.parse(value.completedAt))||receiptIds.has(value.activityId)||sessionIds.has(value.sessionId))throw Error('Invalid, duplicate or orphaned activity receipt.');
    const s=value.summary;
    if(!exact(s,['completedCount','gradedCount','correctCount','avgAccuracy','completionUnits','gradedUnits'])||
       !integer(s.completedCount,1,50)||!integer(s.gradedCount,0,s.completedCount)||!integer(s.correctCount,0,s.gradedCount)||
       !integer(s.avgAccuracy,0,100)||s.completionUnits!==s.completedCount||s.gradedUnits!==s.correctCount)throw Error('Invalid activity reward summary.');
    const session=history.get(value.sessionId);
    // Reset Progress and older backups can legitimately omit history; a
    // retained receipt must not cause it to be recorded again on restore.
    if(session&&(session.mode!=='custom'||session.completed_items!==s.completedCount||session.correct_items!==s.correctCount))throw Error('Activity receipt does not match study history.');
    const receipt=structuredClone(value) as unknown as ActivityCompletionReceipt;
    receiptBytes+=utf8ByteLength(JSON.stringify({...receipt,acknowledgedAt:null}));
    if(receiptBytes>SAVE_BACKUP_RECEIPT_LIMITS.bytes)throw Error('Activity receipt byte budget exceeded.');
    receiptIds.add(receipt.activityId);sessionIds.add(receipt.sessionId);
    activity_receipts.push(receipt);
  }
  return {game_saves,activity_receipts};
}

export async function decodeSaveLibraryBackup(raw:string,limits:AssetLibraryBackupLimits):Promise<DecodedSaveLibraryBackup>{
  assertBackupJsonSize(raw,limits);
  const parsed:unknown=JSON.parse(raw);
  if(!exact(parsed,['backup_version','app','library','game_assets','game_saves','activity_receipts'])||parsed.backup_version!==3||parsed.app!=='StudyVerse Offline')throw Error('Invalid version 3 save library backup.');
  const {library,projects}=await decodeAssetLibraryBackup(JSON.stringify({backup_version:2,app:parsed.app,library:parsed.library,game_assets:parsed.game_assets}),limits,{allowSaveModules:true});
  const records=validateSaveLibraryRecords(library,parsed.game_saves,parsed.activity_receipts);
  const normalized=uninstalledAssetBackupLibrary(library,projects);
  return {...records,projects,library:{...normalized,game_modules:normalized.game_modules?.map(m=>(m.game_type==='study_adventure'||m.game_type==='independent')?{...m,installed:false}:m)}};
}
export async function serializeSaveLibraryBackup(backup:SaveLibraryBackup,limits:AssetLibraryBackupLimits):Promise<string>{
  const normalized=uninstalledAssetBackupLibrary(backup.library,backup.game_assets);
  const raw=JSON.stringify({...backup,library:{...normalized,game_modules:normalized.game_modules?.map(m=>(m.game_type==='study_adventure'||m.game_type==='independent')?{...m,installed:false}:m)}});
  await decodeSaveLibraryBackup(raw,limits);
  return raw;
}
