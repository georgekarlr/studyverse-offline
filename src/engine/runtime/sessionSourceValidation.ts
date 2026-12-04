import type {FullLibraryBackup,StoredGameModuleRecord,GameFrameworkId,GameModuleFile} from '../../types/study';
import {normalizeFilePath,validateProjectFiles,projectUsesLocalThree,projectUsesLocalBabylon} from '../multiFileBundler';
import {isSessionFrameworkSupported,isSessionEntryPath,isSessionSourcePath} from './sessionFrameworkPolicy';
import {validateSessionSupportedTypes} from './sessionAuthoring';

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
  if(validateProjectFiles(framework,files,entryFile,three,babylon).some(d=>d.severity==='error'))throw Error('Fix session project diagnostics before saving or restoring.');
}
export function assertSessionBackupModule(module:StoredGameModuleRecord):void{
  if(module.game_type!=='study_session')return;
  if(module.id==='standard'||module.is_builtin||module.is_compiled_app||module.compiled_html!==undefined||module.portable_package!==undefined)throw Error('Session backup requires an editable source project; compiled session distribution is not supported yet.');
  validateSessionSupportedTypes(module.supported_types);
  if(!module.files||!module.entry_file)throw Error('Session backup requires complete source files and entry.');
  assertSessionSourceFiles(module.framework,module.files,module.entry_file,module.source_code);
}
export function validateSessionBackupLibrary(library:FullLibraryBackup):void{
  for(const module of library.game_modules??[])assertSessionBackupModule(module);
}
export function uninstalledSessionBackupLibrary(library:FullLibraryBackup):FullLibraryBackup{
  validateSessionBackupLibrary(library);
  return {...library,game_modules:library.game_modules?.map(module=>module.game_type==='study_session'?{...module,installed:false}:module)};
}
