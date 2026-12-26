import { FullLibraryBackupSchema } from '../schemas';
import type { FullLibraryBackup } from '../../types/study';
import {validateSessionBackupLibrary,uninstalledSessionBackupLibrary} from './sessionSourceValidation';
import { assertAssetBudget, type AssetBudget, type PreparedCandidateAsset } from './assetPreflight';
import { decodeAssetBackupEntries, type AssetBackupEntry } from './assetBackupEntries';
import { decodeSessionGlb } from './sessionGlbDecode.js';

export interface AssetLibraryBackupLimits {
  readonly maxJsonBytes: number;
  readonly maxProjects: number;
  readonly maxAssets: number;
  readonly maxAssetBytes: number;
  readonly project: AssetBudget;
  readonly sessionProject?: AssetBudget;
}
export interface AssetBackupProject {
  readonly moduleId: string;
  readonly entries: readonly AssetBackupEntry[];
}
export interface AssetLibraryBackup {
  readonly backup_version: 2;
  readonly app: 'StudyVerse Offline';
  readonly library: FullLibraryBackup;
  readonly game_assets: readonly AssetBackupProject[];
}
export interface RestoredAssetProject {
  readonly moduleId: string;
  readonly assets: readonly PreparedCandidateAsset[];
}

export function assertAssetLibraryLimits(limits: AssetLibraryBackupLimits): void {
  assertAssetBudget(limits.project);
  if (limits.sessionProject !== undefined) assertAssetBudget(limits.sessionProject);
  if (![limits.maxJsonBytes,limits.maxProjects,limits.maxAssets,limits.maxAssetBytes].every(n=>Number.isSafeInteger(n)&&n>0)) {
    throw new Error('Invalid library backup limits.');
  }
}

export function assertBackupJsonSize(raw: string, limits: AssetLibraryBackupLimits): void {
  assertAssetLibraryLimits(limits);
  if (raw.length>limits.maxJsonBytes || new TextEncoder().encode(raw).byteLength>limits.maxJsonBytes) {
    throw new Error('Library backup exceeds the UTF-8 byte limit.');
  }
}

function exactKeys(value: unknown, keys: readonly string[]): value is Record<string,unknown> {
  return Boolean(value && typeof value==='object' && !Array.isArray(value) &&
    Object.keys(value).length===keys.length && keys.every(k=>Object.hasOwn(value as object,k)));
}

export function assertLibraryAssetTotals(
  projects: readonly {readonly moduleId?:string; entries: readonly {byteLength:number}[]}[],
  limits: AssetLibraryBackupLimits,
  budgetsByModule?: ReadonlyMap<string, AssetBudget>
): void {
  assertAssetLibraryLimits(limits);
  if (projects.length>limits.maxProjects) throw new Error('Library asset project limit exceeded.');
  let count=0,bytes=0;
  for (const project of projects) {
    const budget=(project.moduleId!==undefined?budgetsByModule?.get(project.moduleId):undefined)??limits.project;
    if (!Array.isArray(project.entries)||!project.entries.length||project.entries.length>budget.maxFiles) throw new Error('Invalid asset project entries.');
    if (project.entries.length>limits.maxAssets-count) throw new Error('Library asset count exceeded.');
    count+=project.entries.length;
    let projectBytes=0;
    for(const entry of project.entries) {
      const n=entry?.byteLength;
      if (!Number.isSafeInteger(n)||n<=0||n>budget.maxFileBytes||
        n>budget.maxTotalBytes-projectBytes||n>limits.maxAssetBytes-bytes) throw new Error('Library asset byte budget exceeded.');
      bytes+=n;projectBytes+=n;
    }
  }
}

/** Explicit version 2 wrapper. Old version 1 readers reject this envelope. */
export async function decodeAssetLibraryBackup(raw:string,limits:AssetLibraryBackupLimits,options?:{allowSaveModules:true}):Promise<{library:FullLibraryBackup;projects:RestoredAssetProject[]}> {
  assertBackupJsonSize(raw,limits);
  const parsed:unknown=JSON.parse(raw);
  if (!exactKeys(parsed,['backup_version','app','library','game_assets']) ||
      parsed.backup_version!==2||parsed.app!=='StudyVerse Offline'||!Array.isArray(parsed.game_assets)) throw new Error('Invalid version 2 library backup.');
  const source=parsed.library;
  const imageKeys = source && typeof source === 'object' && Object.hasOwn(source,'study_images') ? ['study_images'] : [];
  if (!exactKeys(source,[...imageKeys,'backup_version','app','exported_at','preferences','study_sets','study_items','item_revisions','study_sessions','study_attempts','game_sessions','game_results','game_modules']) ||
      !Array.isArray(source.game_modules)||!source.game_modules.length) throw new Error('Version 2 backup requires complete library records.');
  const validated=FullLibraryBackupSchema.safeParse(source);
  if(!validated.success) throw new Error('Invalid version 2 library records.');
  const library=validated.data as FullLibraryBackup;
  validateSessionBackupLibrary(library);
  if(!options?.allowSaveModules&&library.game_modules?.some(m=>m.game_type==='study_adventure'||m.game_type==='independent'||(m.state_version??1)!==1))throw Error('Version 2 cannot represent save-bearing game modules.');
  const modules=new Map(library.game_modules!.map(module=>[module.id,module]));
  if(modules.size!==library.game_modules!.length) throw new Error('Duplicate game module in backup.');
  const seen=new Set<string>();
  const projects:AssetBackupProject[]=[];
  const budgetsByModule=new Map<string,AssetBudget>();
  for(const entry of parsed.game_assets) {
    if(!exactKeys(entry,['moduleId','entries'])||typeof entry.moduleId!=='string'||!Array.isArray(entry.entries)||
       seen.has(entry.moduleId)) throw new Error('Invalid or duplicate asset project in backup.');
    const module=modules.get(entry.moduleId);
    const gameType=module?.game_type??'standard_study';
    const standardAllowed=gameType==='standard_study';
    const sessionAllowed=gameType==='study_session'&&module?.framework==='vanilla';
    if(!module||module.is_builtin||module.is_compiled_app||module.compiled_html!==undefined||module.portable_package!==undefined||
       (!standardAllowed&&!sessionAllowed)) throw new Error('Assets require an editable Standard or Vanilla Session project in the backup.');
    seen.add(entry.moduleId);
    budgetsByModule.set(entry.moduleId,sessionAllowed&&limits.sessionProject?limits.sessionProject:limits.project);
    projects.push({moduleId:entry.moduleId,entries:entry.entries as AssetBackupEntry[]});
  }
  assertLibraryAssetTotals(projects,limits,budgetsByModule);
  const restored:RestoredAssetProject[]=[];
  for(const project of projects) {
    const module=modules.get(project.moduleId)!;
    const paths=[...(module.files??[]).map(file=>file.path),...(module.entry_file?[module.entry_file]:[])];
    const budget=budgetsByModule.get(project.moduleId)??limits.project;
    const assets=await decodeAssetBackupEntries(project.entries,paths,budget);
    if(module.game_type==='study_session'){
      for(const asset of assets){
        if(asset.descriptor.mediaType!=='image/png'&&asset.descriptor.mediaType!=='model/gltf-binary'){
          throw new Error('Only static PNG and self-contained GLB candidates are supported for Session games.');
        }
        if(asset.descriptor.mediaType==='model/gltf-binary'){
          decodeSessionGlb(asset.bytes);
        }
      }
    }
    restored.push({moduleId:project.moduleId,assets});
  }
  return {library,projects:restored};
}

/** Installation is device-local for binary projects. Keep v2 backups readable by earlier v2 clients. */
export function uninstalledAssetBackupLibrary(library:FullLibraryBackup,projects:readonly {moduleId:string}[]):FullLibraryBackup {
  const ids=new Set(projects.map(project=>project.moduleId));
  const normalized=uninstalledSessionBackupLibrary(library);
  return {...normalized,game_modules:normalized.game_modules?.map(module=>ids.has(module.id)?{...module,installed:false}:module)};
}

export function serializeAssetLibraryBackup(backup:AssetLibraryBackup,limits:AssetLibraryBackupLimits):string {
  const budgetsByModule=new Map<string,AssetBudget>();
  if(limits.sessionProject&&backup.library.game_modules){
    for(const module of backup.library.game_modules){
      if(module.game_type==='study_session'){
        budgetsByModule.set(module.id,limits.sessionProject);
      }
    }
  }
  assertLibraryAssetTotals(backup.game_assets,limits,budgetsByModule);
  const raw=JSON.stringify({...backup,library:uninstalledAssetBackupLibrary(backup.library,backup.game_assets)});
  assertBackupJsonSize(raw,limits);
  return raw;
}
