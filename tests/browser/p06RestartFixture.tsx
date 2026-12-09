// Included only in the explicit loopback synthetic CI build. No production
// route, authentication bypass, or real-account access is added.
import React,{useEffect,useState,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {AdventureRestartFixture} from './p07RestartFixture';
import {MixedAssetRestartFixture} from './p06MixedAssetRestartFixture';
import {AuthProvider} from '../../src/auth/AuthProvider';
import {AccessGate} from '../../src/auth/AccessGate';
import {openAccountWorkspace} from '../../src/persistence/accountWorkspace';
import type {OfflineSqliteDatabase} from '../../src/persistence/sqliteDatabase';
import {StudyRepository} from '../../src/persistence/repository';
import {SessionPracticeLaunchView} from '../../src/components/player/PracticePlayerView';
import {PracticeSetupModal} from '../../src/components/player/PracticeSetupModal';
import {createSessionStarter} from '../../src/engine/runtime/sessionAuthoring';
import {LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS} from '../../src/engine/runtime/sessionCompatibility';
import {SESSION_FRAMEWORKS} from '../../src/engine/runtime/sessionFrameworkPolicy';
import {buildPreparedSessionRunnableApp} from '../../src/engine/runtime/sessionRunnableBuilder';
import {assertSessionBackupModule} from '../../src/engine/runtime/sessionSourceValidation';
import {CANONICAL_SEED_FIXTURE} from '../../src/data/seedStudySet';
import {projectWorkloadItems} from './p07aWorkloadIdentity.mjs';
import {isIntegrationTypeEnabled} from '../../src/engine/gameIntegrationTypes';
import type {PracticeLaunchConfig,StudyItemType} from '../../src/types/study';
import '../../src/index.css';

const OWNER='00000000-0000-4000-8000-000000000005',SET='p06-restart-mixed';
const types:StudyItemType[]=['flashcard','multiple_choice'];
const ORIENTATION_SET='p07a-seven-item-matrix';
const marker='P06_UNTRUSTED_OUTER_HOST';
function requireCondition(condition:unknown,message:string):asserts condition{if(!condition)throw Error(message);}
function projects(repo:StudyRepository){return [...repo.listSessionSourceProjects(),...repo.listSessionRunnableProjects()].sort((a,b)=>a.name.localeCompare(b.name));}
async function digest(value:unknown){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))),n=>n.toString(16).padStart(2,'0')).join('');}
async function snapshot(repo:StudyRepository,db:OfflineSqliteDatabase){
  const modules=projects(repo),set=repo.getStudySetWithItems(SET);
  for(const mod of modules)assertSessionBackupModule(mod);
  const publicEnabled=isIntegrationTypeEnabled('study_session');
  const publicIds=repo.listGameModules().filter(m=>m.game_type==='study_session').map(m=>m.id).sort();
  requireCondition(JSON.stringify(publicIds)===JSON.stringify(publicEnabled?modules.map(m=>m.id).sort():[]),'Public catalog does not match registry readiness.');
  const adventureEnabled=isIntegrationTypeEnabled('study_adventure');
  const independentEnabled=isIntegrationTypeEnabled('independent');
  const orientationSet=repo.getStudySetWithItems(ORIENTATION_SET);
  // Read-only, synthetic-only snapshots: exact durable canonical records
  // and separate graded orientation rows, ordered by stable primary keys.
  const rows=(sql:string,args:string[])=>db.raw.exec(sql,args)[0]?.values??[];
  const orientationHistory={
    sessions:rows('SELECT id,total_items,completed_items,correct_items,average_score FROM study_sessions WHERE study_set_id=? ORDER BY id',[ORIENTATION_SET]),
    attempts:rows('SELECT id,session_id,study_item_id,item_type,is_correct,is_completion_only,score,needs_review,user_response_json FROM study_attempts WHERE study_set_id=? ORDER BY id',[ORIENTATION_SET]),
  };
  const canonicalHistoryDigest=await digest([
    rows('SELECT * FROM study_sessions WHERE study_set_id<>? ORDER BY id',[ORIENTATION_SET]),
    rows('SELECT * FROM study_attempts WHERE study_set_id<>? ORDER BY id',[ORIENTATION_SET]),
  ]);
  return {publicEnabled,adventureEnabled,independentEnabled,orientationHistory,canonicalHistoryDigest,orientationItemDigest:orientationSet?await digest(orientationSet.items):null,modules:await Promise.all(modules.map(async m=>({id:m.id,name:m.name,framework:m.framework,compiled:!!m.is_compiled_app,installed:m.installed,digest:await digest(m)}))),setId:set?.id??null,itemDigest:set?await digest(set.items):null,workloadItemDigest:set?await digest(projectWorkloadItems(set.items)):null,
    sessions:Number(db.raw.exec('SELECT COUNT(*) FROM study_sessions')[0].values[0][0]),attempts:Number(db.raw.exec('SELECT COUNT(*) FROM study_attempts')[0].values[0][0]),
    correct:Number(db.raw.exec('SELECT COUNT(*) FROM study_attempts WHERE study_set_id=? AND item_type=? AND score=1',[SET,'multiple_choice'])[0].values[0][0])};
}
function Fixture({owner}:{owner:string}){
  const [workspace,setWorkspace]=useState<{repo:StudyRepository;db:OfflineSqliteDatabase}|null>(null);
  const [info,setInfo]=useState<Awaited<ReturnType<typeof snapshot>>|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[setup,setSetup]=useState(false),[config,setConfig]=useState<PracticeLaunchConfig|null>(null);
  const running=useRef(false);
  useEffect(()=>{
    let active=true,db:OfflineSqliteDatabase|undefined;
    void (async()=>{
      try{
        requireCondition(location.origin==='http://127.0.0.1:4175'&&owner===OWNER,'Disposable fixture requires the synthetic loopback account.');
        db=await openAccountWorkspace(owner);
        if(!active){db.close();return;}
        const repo=new StudyRepository(db);
        const data=await snapshot(repo,db);
        if(active){setWorkspace({repo,db});setInfo(data);}
      }catch(e){if(active)setError(String(e));}
    })();
    return()=>{active=false;db?.close();};
  },[owner]);
  async function refresh(){if(workspace)setInfo(await snapshot(workspace.repo,workspace.db));}
  async function seed(){
    if(!workspace||running.current)return;
    running.current=true;setBusy(true);setError('');
    try{
      const {repo}=workspace;
      requireCondition(navigator.onLine&&projects(repo).length===0&&!repo.getStudySetWithItems(SET),'Seed only a fresh online synthetic workspace.');
      const [flash,choice]=CANONICAL_SEED_FIXTURE.items;
      requireCondition(flash.item_type==='flashcard'&&choice.item_type==='multiple_choice','Missing canonical fixture.');
      await repo.createStudySet({id:SET,title:'P06 restart library questions',items:[
        {...flash,content:{...flash.content,front:'P06 actual library flashcard'}},
        {...choice,content:{...choice.content,question:'P06 actual library question: 4 + 5?',options:[{id:'a',text:'7'},{id:'b',text:'9'},{id:'c',text:'11'}]},answer_key:{...choice.answer_key,explanation:{general:'4 + 5 = 9.'}}}
      ]});
      if(isIntegrationTypeEnabled('study_adventure'))await repo.createStudySet({id:ORIENTATION_SET,title:'P07A seven item orientation matrix',items:CANONICAL_SEED_FIXTURE.items});
      for(const {id:framework} of SESSION_FRAMEWORKS){
        const starter=createSessionStarter(types,framework),sourceCode=starter.files.find(f=>f.path===starter.entryFile)!.content;
        const saved=await repo.saveSessionSourceProject({name:'P06 source '+framework,description:'Disposable restart fixture',framework,supported_types:types,session_requirements:LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS,installed:false,source_code:sourceCode,files:starter.files,entry_file:starter.entryFile},null);
        await repo.setSessionSourceProjectInstalled(repo.getProjectAssetSaveToken(saved.id)!,true);
        const html=await buildPreparedSessionRunnableApp({name:'P06 compiled '+framework,framework,supportedTypes:types,sessionRequirements:LEGACY_NORMAL_ONLY_SESSION_REQUIREMENTS,sourceCode,files:starter.files,entryFile:starter.entryFile});
        const poisoned=html.replace('StudyVerseSessionStandalone.startStandaloneSession();','document.body.textContent="'+marker+'";throw Error("'+marker+'");');
        requireCondition(poisoned!==html,'Outer-host marker not replaced.');
        const imported=await repo.saveSessionRunnableProject(poisoned);
        requireCondition(!imported.installed,'Imported app must start uninstalled.');
        await repo.setSessionRunnableProjectInstalled(repo.getProjectAssetSaveToken(imported.id)!,true);
      }
      await refresh();
    }catch(e){setError(String(e));}finally{running.current=false;setBusy(false);}
  }
  const set=workspace?.repo.getStudySetWithItems(SET);
  const mods=workspace?projects(workspace.repo):[];
  return <main className="mx-auto max-w-5xl p-4 space-y-3">
    <h1>Disposable P06 production restart fixture</h1>
    {error&&<p role="alert">{error}</p>}
    {info&&workspace&&<><p id="fixture-ready">Ready</p><pre id="fixture-snapshot" className="max-h-24 overflow-auto text-xs">{JSON.stringify(info)}</pre>
      {!config&&<div className="flex flex-wrap gap-2"><button type="button" disabled={busy||!navigator.onLine||mods.length>0} onClick={()=>void seed()}>Seed restart projects</button><button type="button" disabled={busy||mods.length!==8||!set} onClick={()=>setSetup(true)}>Configure restart session</button></div>}
      {setup&&set&&<PracticeSetupModal open sets={[set]} initialSelectedSetIds={[set.id]} installedModules={workspace.repo.listInstalledGameModules()} sessionProjects={mods} sessionAssetBearingIds={workspace.repo.listAssetBearingModuleIds()} itemProgressBySet={new Map()} onLaunch={next=>{setSetup(false);setConfig(next);}} onClose={()=>setSetup(false)}/>}
      {!config&&!setup&&<AdventureRestartFixture repo={workspace.repo} onChanged={()=>void refresh().catch(e=>setError(String(e)))}/>}
      {config&&<SessionPracticeLaunchView key={config.sessionModuleId} config={config} modules={mods} prefs={workspace.repo.getPreferences()} repo={workspace.repo} sessionEnabled onSessionRecorded={()=>{void refresh().catch(e=>setError(String(e)));}} onExit={()=>{setConfig(null);void refresh().catch(e=>setError(String(e)));}} onRestartStandard={()=>setError('Unexpected Standard fallback')}/>}
    </>}
  </main>;
}
if(location.origin==='http://127.0.0.1:4175')createRoot(document.getElementById('root')!).render(<AuthProvider><AccessGate workspace={owner=>['#mixed-assets','#mixed-assets-public'].includes(location.hash)?<MixedAssetRestartFixture key={owner+location.hash} owner={owner} publicWorkspace={location.hash==='#mixed-assets-public'}/>:<Fixture key={owner} owner={owner}/>}/></AuthProvider>);
else document.getElementById('root')!.textContent='Disposable fixture is not available on this origin.';
