// This component is reachable only from the existing synthetic loopback
// restart entry after AuthProvider/AccessGate. Its database is separate from
// the main restart history and performance workloads.
import {useEffect,useRef,useState} from 'react';
import {IndexedDbPersistenceBackend,OfflineSqliteDatabase,SQLITE_VERIFICATION_DB_PREFIX} from '../../src/persistence/sqliteDatabase';
import {StudyRepository} from '../../src/persistence/repository';
import {openAccountWorkspace} from '../../src/persistence/accountWorkspace';
import {SESSION_ASSET_LIMITS} from '../../src/engine/runtime/sessionAssetInspection.js';
import {buildSavedSessionRunnableApp} from '../../src/engine/runtime/sessionRunnableBuilder';
import {parseSessionRunnableApp,verifyParsedSessionRunnableAssets} from '../../src/engine/runtime/sessionRunnableImport';
import {SessionPracticeLaunchView} from '../../src/components/player/PracticePlayerView';
import {CANONICAL_SEED_FIXTURE} from '../../src/data/seedStudySet';
import type {PracticeLaunchConfig} from '../../src/types/study';
import {createMixedSessionAssetFixture} from './p06MixedAssetFixture';

const SET='p06-mixed-asset-restart';
const DB=SQLITE_VERIFICATION_DB_PREFIX+'mixed-asset-restart';
function requireCondition(value:unknown,message:string):asserts value{if(!value)throw Error(message);}
const digest=async(value:unknown)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))),n=>n.toString(16).padStart(2,'0')).join('');
const projects=(repo:StudyRepository)=>[...repo.listSessionSourceProjects(),...repo.listSessionRunnableProjects()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
async function snapshot(repo:StudyRepository,db:OfflineSqliteDatabase){
  const mods=projects(repo),set=repo.getStudySetWithItems(SET);
  const source=mods.find(m=>!m.is_compiled_app),compiled=mods.find(m=>m.is_compiled_app);
  let assets:{path:string;digest:string}[]=[],compiledAssets:{path:string;digest:string}[]=[],revision:string|null=null,version:number|null=null;
  if(source){
    const loaded=await repo.readSavedProjectAssets(source.id,SESSION_ASSET_LIMITS.assets);
    requireCondition(loaded.revision,'Missing source asset revision');
    revision=loaded.revision.revision;
    assets=await Promise.all(loaded.revision.assets.map(async a=>({path:a.descriptor.path,digest:await digest(Array.from(a.bytes))})));
    assets.sort((a,b)=>a.path.localeCompare(b.path));
  }
  if(compiled){
    requireCondition(compiled.compiled_html,'Missing compiled HTML');
    const parsed=parseSessionRunnableApp(compiled.compiled_html);
    version=parsed.manifest.version;
    requireCondition(version===3&&parsed.assets?.length===2,'Missing mixed v3 assets');
    await verifyParsedSessionRunnableAssets(parsed.assets);
    compiledAssets=await Promise.all(parsed.assets.map(async a=>({path:a.path,digest:await digest(Array.from(Uint8Array.from(atob(a.dataBase64),c=>c.charCodeAt(0))))})));
    compiledAssets.sort((a,b)=>a.path.localeCompare(b.path));
    requireCondition(JSON.stringify(assets)===JSON.stringify(compiledAssets),'Source and compiled asset bytes differ');
  }
  return {modules:await Promise.all(mods.map(async m=>({id:m.id,name:m.name,compiled:!!m.is_compiled_app,installed:m.installed,digest:await digest(m)}))),revision,assets,compiledAssets,version,itemDigest:set?await digest(set.items):null,
    sessions:Number(db.raw.exec('SELECT COUNT(*) FROM study_sessions')[0].values[0][0]),
    attempts:Number(db.raw.exec('SELECT COUNT(*) FROM study_attempts')[0].values[0][0]),
    historyDigest:await digest([db.raw.exec('SELECT * FROM study_sessions ORDER BY id')[0]?.values??[],db.raw.exec('SELECT * FROM study_attempts ORDER BY id')[0]?.values??[]])};
}
export function MixedAssetRestartFixture({owner,publicWorkspace=false}:{owner:string;publicWorkspace?:boolean}){
  const [workspace,setWorkspace]=useState<{repo:StudyRepository;db:OfflineSqliteDatabase}|null>(null);
  const [info,setInfo]=useState<Awaited<ReturnType<typeof snapshot>>|null>(null);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[config,setConfig]=useState<PracticeLaunchConfig|null>(null);
  const running=useRef(false);
  useEffect(()=>{
    let active=true,db:OfflineSqliteDatabase|undefined;
    void(async()=>{
      try{
        requireCondition(location.origin==='http://127.0.0.1:4175'&&owner==='00000000-0000-4000-8000-000000000005','Mixed restart requires synthetic loopback account');
        db=publicWorkspace?await openAccountWorkspace(owner):await OfflineSqliteDatabase.open({backend:new IndexedDbPersistenceBackend('account:'+owner,DB)});
        if(!active){db.close();return;}
        const repo=new StudyRepository(db);
        const data=await snapshot(repo,db);
        if(active){setWorkspace({repo,db});setInfo(data);}
      }catch(e){if(active)setError(String(e));}
    })();
    return()=>{active=false;db?.close();};
  },[owner,publicWorkspace]);
  async function refresh(){if(workspace)setInfo(await snapshot(workspace.repo,workspace.db));}
  function report(e:unknown){setError(String(e));}
  async function seed(){
    if(!workspace||running.current)return;
    running.current=true;setBusy(true);setError('');
    try{
      const {repo}=workspace;
      requireCondition(navigator.onLine&&projects(repo).length===0&&!repo.getStudySetWithItems(SET),'Seed only empty online mixed fixture');
      await repo.ensureBuiltinGameModules();
      const flash=CANONICAL_SEED_FIXTURE.items.find(i=>i.item_type==='flashcard')!;
      await repo.createStudySet({id:SET,title:'Mixed restart study',items:[flash]});
      const {source,inputs}=await createMixedSessionAssetFixture();
      const saved=await repo.saveSessionSourceProjectWithAssets({name:'Mixed restart source',description:'Synthetic mixed restart',game_type:'study_session',framework:'vanilla',supported_types:['flashcard'],installed:false,source_code:source},{expected:null,inputs});
      requireCondition(saved.revision?.assets.length===2,'Mixed source save failed');
      await repo.setSessionSourceProjectInstalled(repo.getProjectAssetSaveToken(saved.module.id)!,true);
      const loaded=await repo.readSavedProjectAssets(saved.module.id,SESSION_ASSET_LIMITS.assets);
      requireCondition(loaded.revision,'Missing installed mixed source assets');
      const raw=await buildSavedSessionRunnableApp(loaded.module,loaded.revision.assets);
      const imported=await repo.saveSessionRunnableProject(raw);
      requireCondition(!imported.installed,'Mixed runnable import must start uninstalled');
      await repo.setSessionRunnableProjectInstalled(repo.getProjectAssetSaveToken(imported.id)!,true);
      await refresh();
    }catch(e){report(e);}finally{running.current=false;setBusy(false);}
  }
  function launch(compiled:boolean){
    if(!workspace)return;
    try{
      requireCondition(!navigator.onLine&&navigator.serviceWorker.controller,'Mixed restart must launch offline under worker');
      const set=workspace.repo.getStudySetWithItems(SET),module=projects(workspace.repo).find(m=>!!m.is_compiled_app===compiled);
      requireCondition(set&&module?.installed,'Missing installed mixed project');
      setConfig({mode:'custom',queue:set.items.map(item=>({queueKey:item.id,studySetId:set.id,studySetTitle:set.title,item,moduleId:'standard',included:true})),shuffle:false,layout:'one_at_a_time',itemsPerPage:1,checkMode:'after_answering',encounterMode:'completion',timerEnabled:false,timerSeconds:60,sessionModuleId:module.id});
    }catch(e){report(e);}
  }
  return <main className="mx-auto max-w-5xl p-4 space-y-3">
    <h1>Disposable mixed asset restart fixture</h1>
    {error&&<p role="alert">{error}</p>}
    {info&&workspace&&<><p id="mixed-fixture-ready">Ready</p><pre id="mixed-fixture-snapshot" className="max-h-24 overflow-auto text-xs">{JSON.stringify(info)}</pre>
      {!config&&<div className="flex gap-2"><button disabled={busy||!navigator.onLine||info.modules.length>0} onClick={()=>void seed()}>Seed mixed asset restart</button><button disabled={busy||navigator.onLine||info.modules.length!==2} onClick={()=>launch(false)}>Launch mixed source offline</button><button disabled={busy||navigator.onLine||info.modules.length!==2} onClick={()=>launch(true)}>Launch mixed compiled offline</button></div>}
      {config&&<SessionPracticeLaunchView key={config.sessionModuleId} config={config} modules={projects(workspace.repo)} prefs={workspace.repo.getPreferences()} repo={workspace.repo} sessionEnabled onSessionRecorded={()=>void refresh().catch(report)} onExit={()=>{setConfig(null);void refresh().catch(report);}} onRestartStandard={()=>report('Unexpected Standard fallback')}/>}
    </>}
  </main>;
}
