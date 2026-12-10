import { assertBackupJsonSize, type AssetLibraryBackupLimits, type AssetBackupProject, type RestoredAssetProject } from './assetLibraryBackup';
import { decodeAssetBackupEntries, encodeAssetBackupEntries } from './assetBackupEntries';
import { decodeSaveLibraryBackup, type SaveLibraryBackup, type DecodedSaveLibraryBackup } from './gameSaveLibraryBackup';
import { prepareUniversalSessionDraft, UNIVERSAL_SESSION_DRAFT_BUDGET } from './assets/universalSessionDraft';
import type { StoredGameModuleRecord } from '../../types/study';

// Bounded interim JSON transfer, not a storage quota. A streaming binary archive remains P11 work.
export const UNIVERSAL_LIBRARY_BACKUP_MAX_JSON_BYTES=96*1024*1024;
export const UNIVERSAL_LIBRARY_BACKUP_MAX_ASSET_BYTES=64*1024*1024;
const MAX_PROJECTS=16,MAX_ASSETS=128;
export interface UniversalLibraryBackup extends Omit<SaveLibraryBackup,'backup_version'> {
  readonly backup_version:4;
  readonly universal_assets:readonly AssetBackupProject[];
}
export interface DecodedUniversalLibraryBackup extends DecodedSaveLibraryBackup {
  readonly universalProjects:readonly RestoredAssetProject[];
}
function exact(v:unknown,keys:readonly string[]):v is Record<string,unknown>{
  return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
}
export function assertUniversalBackupSize(raw:string):void{
  if(raw.length>UNIVERSAL_LIBRARY_BACKUP_MAX_JSON_BYTES||new TextEncoder().encode(raw).byteLength>UNIVERSAL_LIBRARY_BACKUP_MAX_JSON_BYTES)throw Error('Universal backup exceeds the 96 MiB JSON transfer limit.');
}
function sourcePaths(mod:StoredGameModuleRecord):string[]{
  if(mod.game_type!=='study_session'||mod.framework!=='vanilla'||mod.is_builtin||mod.is_compiled_app||mod.portable_package!==undefined||mod.compiled_html!==undefined||!mod.files?.length||!mod.entry_file)throw Error('Quota-backed backup currently supports editable Vanilla Session projects only.');
  return [...mod.files.map(f=>f.path),mod.entry_file];
}
export async function encodeUniversalBackupProject(project:RestoredAssetProject,mod:StoredGameModuleRecord):Promise<AssetBackupProject>{
  return {moduleId:project.moduleId,entries:await encodeAssetBackupEntries(project.assets,sourcePaths(mod),UNIVERSAL_SESSION_DRAFT_BUDGET)};
}
export async function decodeUniversalLibraryBackup(raw:string,legacyLimits:AssetLibraryBackupLimits):Promise<DecodedUniversalLibraryBackup>{
  assertUniversalBackupSize(raw);
  const parsed:unknown=JSON.parse(raw);
  if(!exact(parsed,['backup_version','app','library','game_assets','game_saves','activity_receipts','universal_assets'])||parsed.backup_version!==4||parsed.app!=='StudyVerse Offline'||!Array.isArray(parsed.universal_assets)||parsed.universal_assets.length>MAX_PROJECTS)throw Error('Invalid version 4 library backup.');
  const legacyRaw=JSON.stringify({backup_version:3,app:parsed.app,library:parsed.library,game_assets:parsed.game_assets,game_saves:parsed.game_saves,activity_receipts:parsed.activity_receipts});
  assertBackupJsonSize(legacyRaw,legacyLimits);
  const legacy=await decodeSaveLibraryBackup(legacyRaw,legacyLimits);
  const modules=new Map((legacy.library.game_modules??[]).map(m=>[m.id,m]));
  const seen=new Set(legacy.projects.map(p=>p.moduleId));
  const descriptors:{moduleId:string;entries:unknown;paths:string[]}[]=[];
  let bytes=0,count=0;
  // Validate the entire envelope's resource budget before allocating decoded bytes.
  for(const project of parsed.universal_assets){
    if(!exact(project,['moduleId','entries'])||typeof project.moduleId!=='string'||seen.has(project.moduleId)||!Array.isArray(project.entries)||!project.entries.length||project.entries.length>UNIVERSAL_SESSION_DRAFT_BUDGET.maxFiles)throw Error('Invalid or duplicate quota-backed backup project.');
    const mod=modules.get(project.moduleId);
    if(!mod)throw Error('Orphaned quota-backed backup project.');
    seen.add(project.moduleId);
    const paths=sourcePaths(mod);
    count+=project.entries.length;
    if(count>MAX_ASSETS)throw Error('Universal backup asset count exceeded.');
    for(const e of project.entries){
      if(!e||!Number.isSafeInteger(e.byteLength)||e.byteLength<=0||e.byteLength>UNIVERSAL_SESSION_DRAFT_BUDGET.maxFileBytes||e.byteLength>UNIVERSAL_LIBRARY_BACKUP_MAX_ASSET_BYTES-bytes)throw Error('Universal backup byte budget exceeded.');
      bytes+=e.byteLength;
    }
    descriptors.push({moduleId:project.moduleId,entries:project.entries,paths});
  }
  const universalProjects:RestoredAssetProject[]=[];
  for(const project of descriptors){
    const assets=await decodeAssetBackupEntries(project.entries,project.paths,UNIVERSAL_SESSION_DRAFT_BUDGET);
    await prepareUniversalSessionDraft(assets.map(a=>({path:a.descriptor.path,bytes:a.bytes})),project.paths);
    universalProjects.push({moduleId:project.moduleId,assets});
  }
  const ids=new Set(universalProjects.map(p=>p.moduleId));
  return {...legacy,universalProjects,library:{...legacy.library,game_modules:legacy.library.game_modules?.map(m=>ids.has(m.id)?{...m,installed:false}:m)}};
}
