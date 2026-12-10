import {MAX_RUNNABLE_APP_BYTES} from '../runnableAppBuilder';
import {MAX_ADVENTURE_DOCUMENT_BYTES,ADVENTURE_DOCUMENT_PREFIX} from './adventureSandboxDocument';
import {isAdventureFrameworkSupported} from './adventureFrameworkPolicy';
import {validateAdventureSupportedTypes} from './adventureAuthoring';
import {normalizeSaveStateVersion} from './gameSaveCodec';
import {detectCrossCategoryRunnableMismatch} from './runnableCrossCategoryGuard';
import {ADVENTURE_RUNNABLE_FORMAT,ADVENTURE_RUNNABLE_VERSION,ADVENTURE_MANIFEST_TAG,ADVENTURE_CONFIG_TAG,instantiateAdventureGuest,type AdventureRunnableManifest} from './adventureRunnableContract';
import type {StoredGameModuleRecord} from '../../types/study';
const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function block(raw:string,tag:string):unknown{
  const start=raw.indexOf(tag);
  if(start<0||raw.indexOf(tag,start+tag.length)!==-1)throw Error('Missing or duplicate Adventure metadata block.');
  const end=raw.indexOf('</script>',start+tag.length);
  if(end<0)throw Error('Incomplete Adventure metadata.');
  try{return JSON.parse(raw.slice(start+tag.length,end));}catch{throw Error('Invalid Adventure metadata JSON.');}
}
function manifest(v:unknown):AdventureRunnableManifest{
  if(!exact(v,['format','version','game_type','name','bundle_name','description','framework','supported_types','state_version','built_at'])||
    v.format!==ADVENTURE_RUNNABLE_FORMAT||v.version!==1||v.game_type!=='study_adventure'||typeof v.name!=='string'||!v.name.trim()||v.name.length>256||
    !(v.bundle_name===null||typeof v.bundle_name==='string'&&v.bundle_name.length<=256)||typeof v.description!=='string'||v.description.length>16384||
    !isAdventureFrameworkSupported(v.framework)||typeof v.built_at!=='string'||!Number.isFinite(Date.parse(v.built_at)))throw Error('Invalid Adventure runnable manifest.');
  return {format:ADVENTURE_RUNNABLE_FORMAT,version:ADVENTURE_RUNNABLE_VERSION,game_type:'study_adventure',name:v.name,bundle_name:v.bundle_name,description:v.description,framework:v.framework,supported_types:validateAdventureSupportedTypes(v.supported_types),state_version:normalizeSaveStateVersion(v.state_version),built_at:v.built_at};
}
export function parseAdventureRunnableApp(raw:string){
  if(typeof raw!=='string'||!raw.trim()||raw.length>MAX_RUNNABLE_APP_BYTES||new TextEncoder().encode(raw).byteLength>MAX_RUNNABLE_APP_BYTES)throw Error('Adventure runnable exceeds the 14 MiB HTML limit or is empty.');
  const crossCategoryError=detectCrossCategoryRunnableMismatch(raw,'study_adventure');
  if(crossCategoryError)throw Error(crossCategoryError);
  const metadata=manifest(block(raw,ADVENTURE_MANIFEST_TAG)),config=block(raw,ADVENTURE_CONFIG_TAG);
  if(!exact(config,['manifest','guestDocument','queue'])||JSON.stringify(manifest(config.manifest))!==JSON.stringify(metadata)||!Array.isArray(config.queue))throw Error('Adventure runnable manifest and configuration do not match.');
  const guest=config.guestDocument;
  if(typeof guest!=='string'||guest.length>MAX_ADVENTURE_DOCUMENT_BYTES||new TextEncoder().encode(guest).byteLength>MAX_ADVENTURE_DOCUMENT_BYTES||!guest.startsWith(ADVENTURE_DOCUMENT_PREFIX)||!guest.endsWith('</script></body></html>'))throw Error('Invalid isolated Adventure guest document.');
  instantiateAdventureGuest(guest,'adventure-validation');
  return {manifest:metadata,guestDocument:guest};
}
export function assertAdventureRunnableRecord(mod:StoredGameModuleRecord){
  if(mod.game_type!=='study_adventure'||mod.id==='standard'||mod.is_builtin||!mod.is_compiled_app||typeof mod.compiled_html!=='string'||mod.source_code!==''||mod.files!==undefined||mod.entry_file!==undefined||mod.portable_package!==undefined)throw Error('Invalid compiled Adventure record.');
  const parsed=parseAdventureRunnableApp(mod.compiled_html),m=parsed.manifest;
  if(mod.name!==m.name||mod.bundle_name!==m.bundle_name||mod.description!==m.description||mod.framework!==m.framework||normalizeSaveStateVersion(mod.state_version??1)!==m.state_version||JSON.stringify(validateAdventureSupportedTypes(mod.supported_types))!==JSON.stringify(m.supported_types))throw Error('Saved Adventure metadata does not match the runnable manifest.');
  return parsed;
}
export async function readAdventureRunnableFile(file:Pick<File,'size'|'arrayBuffer'>):Promise<string>{
  if(!Number.isSafeInteger(file.size)||file.size<=0||file.size>MAX_RUNNABLE_APP_BYTES)throw Error('Adventure runnable must be nonempty UTF-8 HTML no larger than 14 MiB.');
  const bytes=await file.arrayBuffer();if(bytes.byteLength!==file.size)throw Error('File changed during read.');
  const raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);parseAdventureRunnableApp(raw);return raw;
}
