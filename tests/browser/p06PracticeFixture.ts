import {createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {CANONICAL_SEED_FIXTURE} from '../../src/data/seedStudySet';
import {SessionPracticeLaunchView} from '../../src/components/player/PracticePlayerView';
import {PracticeSetupModal} from '../../src/components/player/PracticeSetupModal';
import {MemoryPersistenceBackend,OfflineSqliteDatabase} from '../../src/persistence/sqliteDatabase';
import {StudyRepository} from '../../src/persistence/repository';
import type {GameModuleRecord,PracticeLaunchConfig} from '../../src/types/study';
function check(c:unknown,m:string):asserts c{if(!c)throw Error(m);}
export async function verifySessionPracticeFixture(stage:HTMLElement){
  class Backend extends MemoryPersistenceBackend{
    fail=false;
    override async compareAndSwapBytes(expected:Uint8Array|null,bytes:Uint8Array){if(this.fail)throw Error('Controlled session save failure');return super.compareAndSwapBytes(expected,bytes);}
  }
  const backend=new Backend(),db=await OfflineSqliteDatabase.open({backend}),repo=new StudyRepository(db);
  const host=document.createElement('div');stage.append(host);const root=createRoot(host);
  async function wait<T>(get:()=>T|undefined|null|false,label:string):Promise<T>{
    const end=Date.now()+12000;while(Date.now()<end){const v=get();if(v)return v;await new Promise(r=>setTimeout(r,30));}throw Error(label+' '+host.textContent?.slice(0,400));
  }
  const button=(label:string,scope:ParentNode=host)=>[...scope.querySelectorAll<HTMLButtonElement>('button')].find(b=>!b.disabled&&b.textContent?.trim()===label);
  const click=async(label:string,scope:ParentNode=host)=>(await wait(()=>button(label,scope),label+' missing')).click();
  try{
    const item=CANONICAL_SEED_FIXTURE.items.find(i=>i.item_type==='multiple_choice')!;
    if(item.item_type!=='multiple_choice')throw Error('Missing sample');
    const set=await repo.createStudySet({title:'Session Practice fixture',items:[item,item]});
    const draftModule:GameModuleRecord={id:'p06-fixture',name:'Persistent Practice Fixture',bundle_name:null,description:'',game_type:'study_session',framework:'vanilla',supported_types:['multiple_choice'],installed:true,is_builtin:false,source_code:
      "export function renderSession(ctx){let state;let identity=Math.random();const unsub=ctx.subscribe(s=>{state=s;parent.postMessage({type:'P06_PRACTICE_STATE',identity,state:s},'*');});const receive=e=>{if(e.source!==parent)return;if(e.data?.type==='P06_PRACTICE_ANSWER')ctx.submit({kind:'single_choice',choiceId:state.item.content.options[e.data.index].id},state.revision);if(e.data?.type==='P06_PRACTICE_FINISH')ctx.requestFinish(state.revision);};window.addEventListener('message',receive);return ()=>{unsub();window.removeEventListener('message',receive);};}",
      created_at:'',updated_at:''};
    const saved=await repo.saveSessionSourceProject(draftModule,null);
    const module=await repo.setSessionSourceProjectInstalled(repo.getProjectAssetSaveToken(saved.id)!,true);
    const config:PracticeLaunchConfig={mode:'custom',queue:set.items.map(i=>({queueKey:i.id,studySetId:set.id,studySetTitle:set.title,item:i,moduleId:'standard',included:true})),shuffle:false,layout:'one_at_a_time',itemsPerPage:1,checkMode:'review_at_end',timerEnabled:false,timerSeconds:60,sessionModuleId:module.id};
    let recorded=0,exited=0;
    const states:Array<{identity:number;state:{index:number;answeredCount:number;editing:boolean;feedback:unknown}}>=[];
    const listener=(event:MessageEvent)=>{if(event.source===host.querySelector('iframe')?.contentWindow&&event.data?.type==='P06_PRACTICE_STATE')states.push(event.data);};
    window.addEventListener('message',listener);
    try{
      root.render(createElement(SessionPracticeLaunchView,{config,modules:[module],prefs:repo.getPreferences(),repo,sessionEnabled:true,onExit:()=>{exited++;},onSessionRecorded:()=>{recorded++;},onRestartStandard:()=>{exited++;}}));
      const frame=await wait(()=>host.querySelector('iframe'),'Missing session frame');
      await wait(()=>states.length>0&&button('Next'),'Session not active');
      const send=(type:string,index=0)=>frame.contentWindow?.postMessage({type,index},'*');
      send('P06_PRACTICE_ANSWER');
      await wait(()=>states.some(s=>s.state.answeredCount===1),'Answer missing');
      await click('Edit Answer');
      await wait(()=>states.some(s=>s.state.editing),'Edit not reopened');
      send('P06_PRACTICE_ANSWER',1);
      await wait(()=>states.some(s=>s.state.answeredCount===1&&!s.state.editing)&&button('Edit Answer'),'Replacement missing');
      await click('Next');await wait(()=>states.some(s=>s.state.index===1),'Next missing');
      send('P06_PRACTICE_ANSWER');await wait(()=>states.some(s=>s.state.answeredCount===2),'Second answer missing');
      check(states.every(s=>s.identity===states[0].identity&&s.state.feedback===null),'Frame remounted or deferred correctness leaked');
      send('P06_PRACTICE_FINISH');
      const dialog=await wait(()=>host.querySelector('dialog[open]'),'Host confirmation missing');
      await click('Cancel',dialog);await wait(()=>!host.querySelector('dialog[open]'),'Cancel failed');
      check(recorded===0&&host.querySelector('iframe')===frame,'Guest bypassed confirmation');
      backend.fail=true;
      await click('Finish & Review');const confirm=await wait(()=>host.querySelector('dialog[open]'),'Finish dialog missing');
      await click('Finish & Review',confirm);
      await wait(()=>button('Retry Saving Results'),'Save error not recoverable');
      check(Number(db.raw.exec('SELECT COUNT(*) FROM study_sessions')[0].values[0][0])===0,'Failed transaction recorded history');
      backend.fail=false;await click('Retry Saving Results');
      await wait(()=>recorded===1&&host.textContent?.includes('Study results saved.'),'Successful retry missing');
      check(Number(db.raw.exec('SELECT COUNT(*) FROM study_sessions')[0].values[0][0])===1&&Number(db.raw.exec('SELECT COUNT(*) FROM study_attempts')[0].values[0][0])===2,'Duplicate or missing history');
      const rows=db.raw.exec('SELECT user_response_json FROM study_attempts WHERE study_item_id=?',[set.items[0].id])[0]?.values;
      check(JSON.parse(String(rows?.[0]?.[0])).choiceId===item.content.options[1].id,'Replaced response not recorded');
      await click('Back to Library');check(Number(exited)===1&&Number(recorded)===1,'Exit or record callback mismatch');
    }finally{window.removeEventListener('message',listener);}
  }finally{root.unmount();host.remove();db.close();}
}

export async function verifySessionSetupFixture(stage:HTMLElement){
  const db=await OfflineSqliteDatabase.open({backend:new MemoryPersistenceBackend()}),repo=new StudyRepository(db);
  const host=document.createElement('div');stage.append(host);const root=createRoot(host);
  async function wait<T>(get:()=>T|undefined|null|false,label:string):Promise<T>{const end=Date.now()+12000;while(Date.now()<end){const r=get();if(r)return r;await new Promise(r=>setTimeout(r,30));}throw Error(label);}
  try{
    await repo.ensureBuiltinGameModules();
    const items=CANONICAL_SEED_FIXTURE.items.filter(i=>i.item_type==='multiple_choice'||i.item_type==='flashcard');
    const set=await repo.createStudySet({title:'Mixed session selection',items});
    const source="export function renderSession(ctx){return ctx.subscribe(s=>{ctx.container.textContent=String(s.index);});}";
    const draft=await repo.saveSessionSourceProject({name:'Choice-only session',description:'',framework:'vanilla',supported_types:['multiple_choice'],installed:false,source_code:source},null);
    const game=await repo.setSessionSourceProjectInstalled(repo.getProjectAssetSaveToken(draft.id)!,true);
    let config:PracticeLaunchConfig|undefined;
    root.render(createElement(PracticeSetupModal,{open:true,sets:[set],initialSelectedSetIds:[set.id],installedModules:repo.listInstalledGameModules(),sessionProjects:[game],itemProgressBySet:new Map(),onLaunch:c=>{config=c;},onClose:()=>{}}));
    const select=await wait(()=>document.querySelector<HTMLSelectElement>('select[aria-label="Session game"]'),'Session selector missing');
    const scope=select.closest('[role="dialog"]')!;
    const start=()=>[...scope.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent?.trim()==='Start Study Session')!;
    const option=()=>[...select.options].find(o=>o.value===game.id)!;
    check(option().disabled,'Incompatible mixed queue offered a game');
    const flashIndex=set.items.findIndex(i=>i.item_type==='flashcard')+1;
    const include=()=>scope.querySelector<HTMLInputElement>('input[aria-label="Include item '+flashIndex+'"]')!;
    include().click();await wait(()=>!option().disabled,'Excluding unsupported item did not enable game');
    select.value=game.id;select.dispatchEvent(new Event('change',{bubbles:true}));
    await wait(()=>scope.querySelector<HTMLSelectElement>('select[aria-label="Bulk target module"]')?.disabled,'Per-item assignment not disabled');
    include().click();await wait(()=>start().disabled,'Incompatible changed queue did not block launch');
    include().click();await wait(()=>!start().disabled,'Restored queue not launchable');
    const paper=scope.querySelector<HTMLInputElement>('input[name="study-layout-mode"][value="paper_mode"]')!;
    paper.click();await wait(()=>start().disabled,'Paper Mode did not block session game');
    scope.querySelector<HTMLInputElement>('input[name="study-layout-mode"][value="one_at_a_time"]')!.click();
    await wait(()=>!start().disabled,'One-at-a-time mode did not restore selection');
    start().click();const launched=await wait(()=>config,'Session launch missing');
    check(launched.sessionModuleId===game.id&&launched.queue.length===1&&launched.queue[0].item.item_type==='multiple_choice','Wrong session selection or queue');
    // Launch the real host from the actual setup configuration and saved project.
    root.render(createElement(SessionPracticeLaunchView,{config:launched,modules:[game],prefs:repo.getPreferences(),repo,sessionEnabled:true,onExit:()=>{},onSessionRecorded:()=>{},onRestartStandard:()=>{}}));
    await wait(()=>host.querySelector('iframe'),'Saved selection did not launch session runtime');
    check(host.textContent?.includes(game.name),'Application name missing');
    const token=repo.getProjectAssetSaveToken(game.id)!;
    await repo.setSessionSourceProjectInstalled(token,false);
    root.render(createElement(SessionPracticeLaunchView,{key:'recheck',config:launched,modules:[game],prefs:repo.getPreferences(),repo,sessionEnabled:true,onExit:()=>{},onSessionRecorded:()=>{},onRestartStandard:()=>{}}));
    await wait(()=>host.textContent?.includes('Unable to start session game'),'Stale installation not rejected');
    check(!host.querySelector('iframe'),'Uninstalled game launched');
  }finally{root.unmount();host.remove();db.close();}
}
