import {isReservedMarketplaceModuleId} from '../../marketplace/moduleIdentity';
import type {FullLibraryBackup,StoredGameModuleRecord,GameFrameworkId,GameModuleFile} from '../../types/study';
import {normalizeFilePath,validateProjectFiles,projectUsesLocalThree,projectUsesLocalBabylon} from '../multiFileBundler';
import {isSessionFrameworkSupported,isSessionEntryPath,isSessionSourcePath} from './sessionFrameworkPolicy';
import {validateSessionSupportedTypes} from './sessionAuthoring';
import {parseSessionRequirements,sameSessionRequirements} from './sessionCompatibility';
import {parseSessionRunnableApp,type ParsedSessionRunnable} from './sessionRunnableImport';

/** Structural and static validation, not execution or proof of gameplay.
 * Source drafts remain editable; installation and runtime retain their checks. */
export function assertSessionSourceFiles(framework:GameFrameworkId,files:GameModuleFile[],entryFile:string,sourceCode:string):void{
  if(!isSessionFrameworkSupported(framework)||!files.length||!isSessionEntryPath(framework,entryFile)||!sourceCode.trim())throw Error('Invalid session source project.');
  const seen=new Set<string>();
  for(const file of files){
    if(!file.path||normalizeFilePath(file.path)!==file.path||seen.has(file.path.toLowerCase())||!isSessionSourcePath(framework,file.path))throw Error('Invalid or duplicate session source path.');
    seen.add(file.path.toLowerCase());
  }
  if(files.find(file=>file.path===entryFile)?.content!==sourceCode)throw Error('Session entry source does not match the saved project.');
  const source={framework,files,entryFile,sourceCode};
  const three=projectUsesLocalThree(source),babylon=projectUsesLocalBabylon(source);
  if(three&&babylon||(three||babylon)&&framework!=='vanilla')throw Error('Session source requires a supported local engine configuration.');
  const diagnostic=validateProjectFiles(framework,files,entryFile,three,babylon).find(d=>d.severity==='error');
  if(diagnostic)throw Error('Fix session project diagnostics before saving or restoring: '+diagnostic.message);
}
/** Compiled records use the immutable artifact manifest as their metadata authority. */
export function assertSessionRunnableRecord(module:StoredGameModuleRecord):ParsedSessionRunnable{
  if(module.game_type!=='study_session'||module.id==='standard'||module.is_builtin||!module.is_compiled_app||
    typeof module.compiled_html!=='string'||module.portable_package!==undefined||module.source_code!==''||
    module.files!==undefined||module.entry_file!==undefined)throw Error('Invalid compiled session record; editable source and portable packages are not allowed.');
  parseSessionRequirements(module.session_requirements);
  const parsed=parseSessionRunnableApp(module.compiled_html),manifest=parsed.manifest;
  const types=validateSessionSupportedTypes(module.supported_types);
  if(module.name!==manifest.name||module.bundle_name!==manifest.bundle_name||module.description!==manifest.description||
    module.framework!==manifest.framework||JSON.stringify(types)!==JSON.stringify(manifest.supported_types)||
    !sameSessionRequirements(module.session_requirements,manifest.session_requirements))throw Error('Saved session metadata does not match the runnable manifest.');
  return parsed;
}
export function assertSessionBackupModule(module:StoredGameModuleRecord):void{
  if(module.game_type!=='study_session')return;
  parseSessionRequirements(module.session_requirements);
  if(module.is_compiled_app){assertSessionRunnableRecord(module);return;}
  if(module.id==='standard'||module.is_builtin||module.compiled_html!==undefined||module.portable_package!==undefined)throw Error('Invalid editable session backup record.');
  validateSessionSupportedTypes(module.supported_types);
  if(!module.files||!module.entry_file)throw Error('Session backup requires complete source files and entry.');
  assertSessionSourceFiles(module.framework,module.files,module.entry_file,module.source_code);
}
export function validateSessionBackupLibrary(library:FullLibraryBackup):void{
  // This library validation boundary is shared by JSON v1–v4 and ZIP v5.
  // Managed identities must never enter ordinary backup review or restore.
  for(const module of library.game_modules??[]){
    if(isReservedMarketplaceModuleId(module.id))throw new Error('Managed game installations cannot be restored from a library backup.');
    assertSessionBackupModule(module);
  }
}
export function uninstalledSessionBackupLibrary(library:FullLibraryBackup):FullLibraryBackup{
  validateSessionBackupLibrary(library);
  return {...library,game_modules:library.game_modules?.map(module=>module.game_type==='study_session'?{...module,installed:false}:module)};
}
