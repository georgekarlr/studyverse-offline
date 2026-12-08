// Only mounted inside the existing loopback-only authenticated P06 fixture.
// Never a production public-route override.
import React,{useEffect,useRef,useState} from 'react';
import type {StudyRepository} from '../../src/persistence/repository';
import type {GameModuleRecord,AdventureLaunchConfig} from '../../src/types/study';
import type {GameSaveSummary} from '../../src/engine/runtime/gameSaveTypes';
import {createAdventureStarter} from '../../src/engine/runtime/adventureAuthoring';
import {ADVENTURE_FRAMEWORKS} from '../../src/engine/runtime/adventureFrameworkPolicy';
import {buildSavedAdventureRunnableApp} from '../../src/engine/runtime/adventureRunnableBuilder';
import {AdventureLaunchModal} from '../../src/components/player/AdventureLaunchModal';
import {AdventurePlayView} from '../../src/components/player/AdventurePlayView';
import {isIntegrationTypeEnabled} from '../../src/engine/gameIntegrationTypes';

const SET='p06-restart-mixed';
const scope=(id:string)=>({moduleId:id,integrationType:'study_adventure' as const});
async function digest(value:unknown){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))),n=>n.toString(16).padStart(2,'0')).join('');}
async function snapshot(repo:StudyRepository){
  // The parent P06 snapshot and driver assert exact readiness of all three
  // optional categories for each build variant. This fixture owns Adventure
  // catalog isolation and save/receipt integrity, not Independent activation.
  const projects=repo.listAdventureProjects().sort((a,b)=>a.name.localeCompare(b.name));
  const publicIds=repo.listGameModules().filter(m=>m.game_type==='study_adventure').map(m=>m.id).sort();
  if(JSON.stringify(publicIds)!==JSON.stringify(isIntegrationTypeEnabled('study_adventure')?projects.map(m=>m.id).sort():[]))throw Error('Adventure public catalog differs from readiness.');
  return Promise.all(projects.map(async mod=>{
    const save=await repo.readGameSave(scope(mod.id)),receipts=repo.listActivityReceipts(mod.id);
    const world=save?.state as {steps?:number;stars?:number;appliedReceiptIds?:string[]}|undefined;
    return {id:mod.id,name:mod.name,framework:mod.framework,compiled:!!mod.is_compiled_app,installed:mod.installed,moduleDigest:await digest(mod),saveDigest:save?await digest(save):null,revision:save?.revision??null,steps:world?.steps??null,stars:world?.stars??null,receipts:receipts.length,acknowledged:receipts.filter(r=>r.acknowledgedAt&&world?.appliedReceiptIds?.includes(r.activityId)).length,receiptDigest:await digest(receipts)};
  }));
}
export function AdventureRestartFixture({repo,onChanged}:{repo:StudyRepository;onChanged:()=>void}){
  const [info,setInfo]=useState<Awaited<ReturnType<typeof snapshot>>|null>(null);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [setup,setSetup]=useState<{module:GameModuleRecord;summary:GameSaveSummary|null}|null>(null);
  const [launch,setLaunch]=useState<{module:GameModuleRecord;config:AdventureLaunchConfig}|null>(null);
  const running=useRef(false);
  const active=useRef(true);
  const refreshGeneration=useRef(0);
  async function refresh(){const generation=++refreshGeneration.current;const data=await snapshot(repo);if(active.current&&generation===refreshGeneration.current)setInfo(data);}
  useEffect(()=>{active.current=true;void refresh().catch(e=>{if(active.current)setError(String(e));});return()=>{active.current=false;};},[repo]);
  async function seed(){
    if(running.current)return;running.current=true;setBusy(true);setError('');
    try{
      if(!navigator.onLine||repo.listAdventureProjects().length||!repo.getStudySetWithItems(SET))throw Error('Seed only the fresh online synthetic workspace.');
      const types=['multiple_choice'] as const;
      for(const {id:framework} of ADVENTURE_FRAMEWORKS){
        const starter=createAdventureStarter(types,framework);
        const saved=await repo.saveAdventureSourceProject({name:'P07 source '+framework,description:'Disposable restart fixture',framework,supported_types:[...types],state_version:starter.stateVersion,installed:false,source_code:starter.files.find(f=>f.path===starter.entryFile)!.content,files:starter.files,entry_file:starter.entryFile},null);
        const artifact=await buildSavedAdventureRunnableApp({...saved,name:'P07 compiled '+framework});
        const poisoned=artifact.replace('StudyVerseAdventureStandalone.startStandaloneAdventure();','throw Error("P07_UNTRUSTED_OUTER_HOST");');
        if(poisoned===artifact)throw Error('Missing standalone outer host marker.');
        const imported=await repo.saveAdventureRunnableProject(poisoned);
        for(const original of [saved,imported]){
          const mod=await repo.setAdventureProjectInstalled(repo.getProjectAssetSaveToken(original.id)!,true);
          const token=repo.getAdventureLaunchToken(mod.id)!;
          const result=await repo.createScopedGameSavePort(token).write({scope:scope(mod.id),expectedRevision:null,stateVersion:mod.state_version??1,state:{steps:2,stars:0,appliedReceiptIds:[]}});
          if(!result.ok)throw Error(result.error);
        }
      }
      await refresh();
    }catch(e){setError(String(e));}finally{running.current=false;setBusy(false);}
  }
  async function configure(id:string){
    try{const module=repo.getSavedAdventureProject(id);if(!module)throw Error('Missing adventure project');
      const summary=await repo.readGameSaveSummary(scope(id));setSetup({module,summary});
    }catch(e){setError(String(e));}
  }
  const set=repo.getStudySetWithItems(SET);
  return <section className="space-y-3 min-w-0">
    <h2>Disposable P07 restart checks</h2>
    {error&&<p role="alert">{error}</p>}
    <button type="button" onClick={()=>void refresh().catch(e=>setError(String(e)))}>Refresh Adventure snapshot</button>
    {info&&<pre id="adventure-snapshot" className="max-h-24 overflow-auto text-xs">{JSON.stringify(info)}</pre>}
    {!launch&&!setup&&<div className="flex flex-wrap gap-2">
      <button type="button" disabled={busy||!navigator.onLine||!info||info.length!==0||!set} onClick={()=>void seed()}>Seed Adventure restart projects</button>
      {info?.map(mod=><button type="button" key={mod.id} disabled={busy} onClick={()=>void configure(mod.id)}>Configure {mod.name}</button>)}
    </div>}
    {setup&&<AdventureLaunchModal key={setup.module.id} open module={setup.module} saveSummary={setup.summary} sets={set?[set]:[]} onClose={()=>setSetup(null)} onLaunch={config=>{setLaunch({module:setup.module,config});setSetup(null);}}/>}
    {launch&&<AdventurePlayView key={launch.module.id} module={launch.module} config={launch.config} sets={set?[set]:[]} repo={repo} onActivityRecorded={()=>{onChanged();void refresh().catch(e=>setError(String(e)));}} onExit={()=>{setLaunch(null);onChanged();void refresh().catch(e=>setError(String(e)));}}/>}
  </section>;
}
