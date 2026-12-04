import type {GameModuleRecord} from '../../types/study';
import {MAX_RUNNABLE_APP_BYTES} from '../runnableAppBuilder';
import {prepareLocalEngineSource} from './localEngineProject';
import {createLocalEngineCapability} from './localEngineBundle';
import {buildAdventureSandboxDocument} from './adventureSandboxDocument';
import {createAdventureSampleQueue,validateAdventureSupportedTypes} from './adventureAuthoring';
import {normalizeSaveStateVersion} from './gameSaveCodec';
import {assertAdventureRunnableRecord,parseAdventureRunnableApp} from './adventureRunnableImport';
import {ADVENTURE_RUNNABLE_FORMAT,ADVENTURE_RUNNABLE_VERSION,ADVENTURE_MANIFEST_TAG,ADVENTURE_CONFIG_TAG,ADVENTURE_TOKEN_SLOT,type AdventureRunnableManifest,type AdventureStandaloneConfig} from './adventureRunnableContract';
import {SANDBOX_CSP_POLICY} from './sandboxPolicy';

const host=createLocalEngineCapability({version:'1',path:'/assets/studyverse-adventure-host-v1.js',globalName:'StudyVerseAdventureStandalone',moduleId:'__host:adventure',label:'Adventure host'});
const json=(v:unknown)=>JSON.stringify(v).replace(/</g,'\\u003c');
const htmlEscape=(v:string)=>v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
export async function buildSavedAdventureRunnableApp(input:GameModuleRecord):Promise<string>{
  const mod=structuredClone(input);
  if(mod.game_type!=='study_adventure'||mod.is_builtin||mod.portable_package!==undefined)throw Error('Choose a saved Adventure game.');
  let manifest:AdventureRunnableManifest,guestDocument:string;
  if(mod.is_compiled_app){({manifest,guestDocument}=assertAdventureRunnableRecord(mod));}
  else{
    const source={framework:mod.framework,files:mod.files,entryFile:mod.entry_file,sourceCode:mod.source_code};
    const bundles=await prepareLocalEngineSource(source);
    guestDocument=buildAdventureSandboxDocument({...source,...bundles},ADVENTURE_TOKEN_SLOT);
    manifest={format:ADVENTURE_RUNNABLE_FORMAT,version:ADVENTURE_RUNNABLE_VERSION,game_type:'study_adventure',name:mod.name,bundle_name:mod.bundle_name,description:mod.description,framework:mod.framework,supported_types:validateAdventureSupportedTypes(mod.supported_types),state_version:normalizeSaveStateVersion(mod.state_version??1),built_at:new Date().toISOString()};
  }
  const config:AdventureStandaloneConfig={manifest,guestDocument,queue:createAdventureSampleQueue(manifest.supported_types)};
  const code=host.scriptFor(await host.load());
  const controls=[['activity','Study Activity'],['approve','Approve Activity'],['decline','Decline'],['previous','Previous'],['next','Next'],['edit','Edit Answer'],['review-button','Finish &amp; Review'],['claim','Confirm &amp; Claim Rewards'],['cancel','Cancel Activity'],['save','Save Sample'],['continue','Continue Sample'],['reset','Reset Sample']].map(([id,label])=>'<button type="button" id="sv-adv-'+id+'" disabled>'+label+'</button>').join('');
  const raw='<!doctype html><html lang="en"><head><meta http-equiv="Content-Security-Policy" content="'+SANDBOX_CSP_POLICY+" frame-src 'self' about:;"+'"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+htmlEscape(manifest.name)+'</title><style>*{box-sizing:border-box}body{margin:0;background:#0f172a;color:#f8fafc;font:16px system-ui;padding:16px}main{max-width:960px;margin:auto;display:grid;gap:12px}button,select{font:inherit;color:inherit;background:#1e293b;border:1px solid #64748b;border-radius:8px;padding:10px}button:disabled{opacity:.45}button:focus-visible{outline:2px solid #818cf8}.controls{display:flex;flex-wrap:wrap;gap:8px}#sv-adv-stage{height: min(70vh,640px);min-height:360px;border:1px solid #64748b;border-radius:12px;overflow:hidden}</style></head><body><main><h1>'+htmlEscape(manifest.name)+'</h1><p>Offline sample adventure. Progress is disposable in this page; no official study history or account saves.</p><label>Answer checking <select id="sv-adv-mode"><option value="review_at_end">Review at End</option><option value="after_answering">After Answering</option></select></label><p id="sv-adv-status" role="status">Preparing sample world…</p><div class="controls">'+controls+'</div><div id="sv-adv-stage"></div><p id="sv-adv-feedback" role="status"></p><div id="sv-adv-review"></div></main>'+ADVENTURE_MANIFEST_TAG+json(manifest)+'</script>'+ADVENTURE_CONFIG_TAG+json(config)+'</script><script>'+code+'\nStudyVerseAdventureStandalone.startStandaloneAdventure();</script></body></html>';
  if(new TextEncoder().encode(raw).byteLength>MAX_RUNNABLE_APP_BYTES)throw Error('Adventure runnable exceeds the 10 MiB limit.');
  parseAdventureRunnableApp(raw);return raw;
}
