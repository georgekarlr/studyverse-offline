import {getSessionSourceRequirements,getSessionRecordRequirements} from './sessionProjectRequirements';
import type {SessionRequirements} from './sessionRequirements';
import type {GameFrameworkId,StudyItemType} from '../../types/study';
import {MAX_RUNNABLE_APP_BYTES} from '../runnableAppBuilder';
import {normalizeProjectFiles} from '../multiFileBundler';
import {prepareLocalEngineSource,type LocalEngineSourceProject} from './localEngineProject';
import {createLocalEngineCapability} from './localEngineBundle';
import {buildSessionSandboxDocument} from './sessionSandboxDocument';
import {assertSessionSourceFiles,assertSessionRunnableRecord} from './sessionSourceValidation';
import {parseSessionRunnableApp} from './sessionRunnableImport';
import type {GameModuleRecord} from '../../types/study';
import {createSessionSampleQueue,validateSessionSupportedTypes} from './sessionAuthoring';
import {SANDBOX_CSP_POLICY} from './sandboxPolicy';
import {STANDALONE_PRESENTATION_CSS,standalonePresentationMarkup} from './standalonePresentation';
import {SESSION_RUNNABLE_FORMAT,SESSION_RUNNABLE_VERSION,SESSION_GUEST_TOKEN_SLOT,SESSION_MANIFEST_TAG,SESSION_CONFIG_TAG,type SessionRunnableManifest,type SessionStandaloneConfig} from './sessionRunnableContract';

const hostCapability=createLocalEngineCapability({version:'1',path:'/assets/studyverse-session-host-v1.js',globalName:'StudyVerseSessionStandalone',moduleId:'__host:session',label:'session host'});
export interface BuildSessionRunnableOptions extends LocalEngineSourceProject{
  name:string;
  bundle_name?:string|null;
  description?:string;
  supportedTypes:readonly StudyItemType[];
  framework:GameFrameworkId;
  sessionRequirements?:SessionRequirements;
}
const scriptJson=(value:unknown)=>JSON.stringify(value).replace(/</g,'\\u003c');
const escapeHtml=(value:string)=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

/** Internal standalone candidate. It is a distinct format, not a v1 Standard
 * runnable. Import and source deletion remain gated pending verification. */
export async function buildPreparedSessionRunnableApp(input:BuildSessionRunnableOptions):Promise<string>{
  const snapshot=structuredClone(input),types=validateSessionSupportedTypes(snapshot.supportedTypes);
  const project=normalizeProjectFiles(snapshot.framework,snapshot.files,snapshot.entryFile,snapshot.sourceCode);
  const sourceCode=project.files.find(f=>f.path===project.entryFile)?.content??'';
  assertSessionSourceFiles(snapshot.framework,project.files,project.entryFile,sourceCode);
  const source={framework:snapshot.framework,files:project.files,entryFile:project.entryFile,sourceCode};
  const bundles=await prepareLocalEngineSource(source);
  const guestDocument=buildSessionSandboxDocument({...source,...bundles},SESSION_GUEST_TOKEN_SLOT);
  const requirements=getSessionSourceRequirements({...source,sessionRequirements:snapshot.sessionRequirements});
  const base={format:SESSION_RUNNABLE_FORMAT as typeof SESSION_RUNNABLE_FORMAT,game_type:'study_session' as const,name:snapshot.name.trim()||'Study Session Game',bundle_name:snapshot.bundle_name?.trim()||null,description:snapshot.description?.trim()||'',framework:snapshot.framework,supported_types:types,built_at:new Date().toISOString()};
  const manifest:SessionRunnableManifest=requirements?{...base,version:SESSION_RUNNABLE_VERSION,session_requirements:requirements}:{...base,version:1};
  return buildTrustedStandaloneDocument(manifest,guestDocument);
}

/** Re-export only validated guest content inside the current trusted host.
 * The original imported host and sample queue are deliberately discarded. */
export async function buildSavedSessionRunnableApp(module:GameModuleRecord):Promise<string>{
  const snapshot=structuredClone(module);
  if(snapshot.game_type!=='study_session'||snapshot.is_builtin||snapshot.portable_package!==undefined)throw Error('Choose a saved session game.');
  if(snapshot.is_compiled_app){
    const {manifest,guestDocument}=assertSessionRunnableRecord(snapshot);
    return buildTrustedStandaloneDocument(manifest,guestDocument);
  }
  return buildPreparedSessionRunnableApp({name:snapshot.name,bundle_name:snapshot.bundle_name,description:snapshot.description,framework:snapshot.framework,supportedTypes:snapshot.supported_types,files:snapshot.files,entryFile:snapshot.entry_file,sourceCode:snapshot.source_code,sessionRequirements:getSessionRecordRequirements(snapshot)});
}

async function buildTrustedStandaloneDocument(manifest:SessionRunnableManifest,guestDocument:string):Promise<string>{
  const config:SessionStandaloneConfig={manifest,guestDocument,queue:createSessionSampleQueue(manifest.supported_types)};
  const hostScript=hostCapability.scriptFor(await hostCapability.load());
  const required=manifest.session_requirements;
  const modeOptions=(required?'':'<option value="review_at_end">Review at End</option><option value="after_answering">After Answering</option>')+
    '<option value="encounter_completion"'+(required?.defaultMode==='completion'?' selected':'')+'>Continuous Completion'+(required?'':' (compatible games)')+'</option><option value="encounter_mastery"'+(required?.defaultMode==='mastery'?' selected':'')+'>Continuous Mastery'+(required?'':' (compatible games)')+'</option>';
  const menu='<h1>'+escapeHtml(manifest.name)+'</h1><p>Offline sample session. No study history is saved.</p><label>Answer checking and progression <select id="sv-session-mode">'+modeOptions+'</select></label>'+(required?'<p>Immediate checking is required for this game.</p>':'')+'<p id="sv-session-progress" role="status">Preparing sample session…</p>'+
    '<div class="controls"><button id="sv-session-prev" type="button">Previous</button><button id="sv-session-next" type="button">Next</button><button id="sv-session-edit" type="button">Edit Answer</button><button id="sv-session-finish" type="button">Finish &amp; Review</button><button id="sv-session-again" type="button">Play Again</button></div>'+
    '<div id="sv-session-confirm" hidden><p id="sv-session-confirm-text"></p><div class="controls"><button id="sv-session-confirm-yes" type="button">Confirm</button><button id="sv-session-confirm-no" type="button">Cancel</button></div></div><p id="sv-session-feedback" role="status"></p><div id="sv-session-review"></div>';
  const html='<!doctype html>\n<html lang="en"><head><meta http-equiv="Content-Security-Policy" content="'+SANDBOX_CSP_POLICY+" frame-src 'self' about:;"+'"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escapeHtml(manifest.name)+'</title><style>'+STANDALONE_PRESENTATION_CSS+'</style></head><body>'+
    standalonePresentationMarkup('sv-session-stage',menu)+SESSION_MANIFEST_TAG+scriptJson(manifest)+'</script>'+SESSION_CONFIG_TAG+scriptJson(config)+'</script><script>'+hostScript+'\nStudyVerseSessionStandalone.startStandaloneSession();</script></body></html>';
  if(new TextEncoder().encode(html).byteLength>MAX_RUNNABLE_APP_BYTES)throw Error('Session runnable application exceeds the 10 MiB limit.');
  parseSessionRunnableApp(html);
  return html;
}
