import {ACTIVE_STUDY_ITEM_TYPES,type GameModuleRecord,type LearnerAnswer,type StudyQueueItem,type CanonicalStudyItem} from '../../src/types/study';
import {CANONICAL_SEED_FIXTURE} from '../../src/data/seedStudySet';
import {ADVENTURE_FRAMEWORKS} from '../../src/engine/runtime/adventureFrameworkPolicy';
import {createAdventureStarter} from '../../src/engine/runtime/adventureAuthoring';
import {buildSavedAdventureRunnableApp} from '../../src/engine/runtime/adventureRunnableBuilder';
import {mountAdventureSandbox,mountImportedAdventureSandbox,type AdventureSandboxOptions,type MountedAdventureSandbox} from '../../src/engine/runtime/adventureSandbox';
import {IndexedDbPersistenceBackend,OfflineSqliteDatabase,SQLITE_VERIFICATION_DB_PREFIX} from '../../src/persistence/sqliteDatabase';
import {StudyRepository} from '../../src/persistence/repository';
import {exportLibraryBackupJson,prepareLibraryBackup,restoreReviewedLibraryBackup} from '../../src/services/libraryBackupService';
import {AdventurePerformanceProbe} from './p07Performance';
import {hasAppliedAdventureReceipt} from '../../src/engine/runtime/adventureReceiptCheckpoint';

function check(value:unknown,label:string):asserts value{if(!value)throw Error(label);}
async function wait<T>(read:()=>T|undefined|null|false,label:string):Promise<T>{
  const end=Date.now()+12000;
  while(Date.now()<end){const result=read();if(result)return result;await new Promise(r=>setTimeout(r,30));}
  throw Error(label);
}
function answer(item:CanonicalStudyItem):LearnerAnswer{
  switch(item.item_type){
    case 'flashcard':return {kind:'flashcard',reviewed:true};
    case 'multiple_choice':return {kind:'single_choice',choiceId:item.answer_key.evaluator.correct_choice_id};
    case 'multiple_select':return {kind:'multiple_select',choiceIds:[...item.answer_key.evaluator.correct_choice_ids]};
    case 'short_answer':case 'fill_blank':return {kind:'exact_text',answers:[item.answer_key.evaluator.expected]};
    case 'matching':return {kind:'matching_pairs',pairs:item.answer_key.evaluator.correct_pairs.map(p=>({...p}))};
    case 'ordering':return {kind:'sequence_order',order:[...item.answer_key.evaluator.correct_order]};
  }
}
function removeDatabase(name:string):Promise<void>{
  check(name.startsWith(SQLITE_VERIFICATION_DB_PREFIX),'Refusing non-fixture database cleanup');
  return new Promise((resolve,reject)=>{const req=indexedDB.deleteDatabase(name);req.onsuccess=()=>resolve();req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Adventure fixture cleanup blocked'));});
}

/** Real opaque iframe runtime + account-shaped disposable IndexedDB. Host
 * drives synthetic correct answers; starter guest must checkpoint and ACK.
 * This is not a full Chrome restart or an authenticated public-route test. */
export async function verifyAdventureRuntimeFixture(stage:HTMLElement){
  const name=SQLITE_VERIFICATION_DB_PREFIX+'p07_'+crypto.randomUUID();
  const backend=new IndexedDbPersistenceBackend('primary_db',name);
  let db=await OfflineSqliteDatabase.open({backend}),repo=new StudyRepository(db);
  const host=document.createElement('div');host.style.cssText='width:390px;height:540px';stage.append(host);
  const types=[...ACTIVE_STUDY_ITEM_TYPES];
  const perf=new AdventurePerformanceProbe();
  try{
    await repo.ensureBuiltinGameModules();
    const set=await repo.createStudySet({title:'P07 disposable seven-type deck',items:types.map(t=>structuredClone(CANONICAL_SEED_FIXTURE.items.find(i=>i.item_type===t)!))});
    const queue:StudyQueueItem[]=set.items.map((item,index)=>({queueKey:'p07-'+index,studySetId:set.id,studySetTitle:set.title,included:true,moduleId:'adventure-fixture',item}));
    const expected:Array<{id:string;state:unknown;revision:number;activityId:string}>=[];
    for(const {id:framework} of ADVENTURE_FRAMEWORKS){
      const starter=createAdventureStarter(types,framework);
      const saved=await repo.saveAdventureSourceProject({name:'P07 '+framework,description:'Synthetic acceptance',framework,supported_types:types,state_version:starter.stateVersion,installed:false,source_code:starter.files.find(f=>f.path===starter.entryFile)!.content,files:starter.files,entry_file:starter.entryFile},null);
      const exportStart=performance.now();
      const html=await buildSavedAdventureRunnableApp(saved);
      perf.record(framework,'source','runnable-export',exportStart);perf.artifact(framework,html);
      // The standalone host is locally generated and trusted; do not load imported outer HTML.
      const outer=document.createElement('iframe');outer.srcdoc=html;outer.style.cssText='width:390px;height:540px';stage.append(outer);
      try{
        const doc=await wait(()=>outer.contentDocument?.getElementById('sv-adv-status')?outer.contentDocument:null,framework+' standalone document');
        const btn=doc.getElementById('sv-adv-activity') as HTMLButtonElement;
        const guest=await wait(()=>!btn.disabled&&doc.querySelector('iframe'),framework+' standalone startup');
        check(guest.getAttribute('sandbox')==='allow-scripts'&&guest.contentDocument===null,'Standalone guest isolation');
        btn.click();await wait(()=>doc.getElementById('sv-adv-status')?.textContent?.includes('Item 1 of 7'),framework+' standalone activity');
        check(doc.querySelector('iframe')===guest,'Standalone activity remounted world');
        (doc.getElementById('sv-adv-cancel') as HTMLButtonElement).click();
        await wait(()=>!btn.disabled,framework+' standalone cancellation');
      }finally{outer.remove();}
      const poisoned=html.replace('StudyVerseAdventureStandalone.startStandaloneAdventure();','throw Error("Untrusted outer host executed");');
      check(poisoned!==html,'Failed to poison outer document');
      const importStart=performance.now();
      const compiled=await repo.saveAdventureRunnableProject(poisoned);
      perf.record(framework,'compiled','validate-and-import',importStart);
      for(const initial of [saved,compiled]){
        const mod=await repo.setAdventureProjectInstalled(repo.getProjectAssetSaveToken(initial.id)!,true);
        const scope={moduleId:mod.id,integrationType:'study_adventure' as const};
        const token=repo.getAdventureLaunchToken(mod.id)!;
        const checkMode=mod.is_compiled_app?'review_at_end':'after_answering';
        const format=mod.is_compiled_app?'compiled' as const:'source' as const;
        let error='',runtime:MountedAdventureSandbox|null=null;
        let deliveryStart:number|null=null;
        const mount=(savedState?:{state:unknown;revision:number})=>{
          const mountStart=performance.now();
          const options:AdventureSandboxOptions={
            source:{framework:mod.framework,files:mod.files,entryFile:mod.entry_file,sourceCode:mod.source_code},
            launchToken:token,savePort:repo.createScopedGameSavePort(token),
            adventure:{moduleId:mod.id,moduleName:mod.name,checkMode,supportedTypes:types,stateVersion:mod.state_version??1,resumedFromSave:!!savedState,initialSavedState:savedState?.state??null,initialSaveRevision:savedState?.revision??null,pendingReceipts:repo.listPendingActivityReceipts(mod.id),availableQueue:queue.map(q=>({...q,moduleId:mod.id}))},
            onStarted:()=>perf.record(framework,format,'mount-to-active',mountStart),
            onAckReceipt:async(activityId,committedRevision)=>{
              const t=performance.now();const receipt=await repo.acknowledgeActivityReceipt(mod.id,activityId,{expectedLaunchToken:token,committedRevision});
              perf.record(framework,format,'durable-ack-transaction',t);
              if(receipt&&deliveryStart!==null){perf.record(framework,format,'recovery-mount-to-durable-ack',deliveryStart);deliveryStart=null;}
              return Boolean(receipt);
            },
            onError:e=>{error=e;}
          };
          const {source,...trusted}=options;
          return mod.is_compiled_app?mountImportedAdventureSandbox(host,mod.compiled_html!,trusted):mountAdventureSandbox(host,options);
        };
        const ready=async(sb:MountedAdventureSandbox)=>wait(()=>{if(error)throw Error(framework+': '+error);return sb.getMountPhase()==='active'&&sb.getState().phase==='world';},framework+' startup');
        try{
          const sb=runtime=mount();
          await ready(sb);
          const frame=sb.frame;
          check(frame.contentDocument===null&&frame.getAttribute('sandbox')==='allow-scripts','Adventure guest isolation');
          const before=repo.listActivityReceipts(mod.id).length;
          check(sb.requestHostActivity()==='opened'&&sb.cancelActivity(),'Activity cancellation failed');
          check(repo.listActivityReceipts(mod.id).length===before,'Cancel recorded reward');
          const activityStart=performance.now();
          check(sb.requestHostActivity()==='opened','Study activity unavailable');
          perf.record(framework,format,'host-activity-open',activityStart);
          for(let i=0;i<types.length;i++){
            const entry=sb.getActiveQueueEntry()!;
            const answerStart=performance.now();
            const res=sb.submitHostAnswer(answer(entry.item.data));
            perf.record(framework,format,'host-answer',answerStart);
            check(res.ok,'Host answer rejected: '+entry.item.item_type);
            check(!JSON.stringify(sb.getState().activity).includes('"answer_key"'),'Private grading key in public activity');
            if(checkMode==='review_at_end')check(sb.getState().activity?.feedback===null,'Deferred correctness leaked');
            if(i+1<types.length)check(sb.navigateActivity(i+1),'Activity navigation rejected');
          }
          const reviewStart=performance.now();
          check(sb.finishHostActivityToReview(),'Review unavailable');
          perf.record(framework,format,'host-review',reviewStart);
          const snap=sb.confirmFinishActivity()!;
          check(snap?.summary.completedCount===7&&snap.summary.correctCount===6,'Trusted completion score');
          const receiptStart=performance.now();
          const receipt=await repo.recordAdventureActivityCompletion({...snap,expectedLaunchToken:token});
          perf.record(framework,format,'official-receipt-transaction',receiptStart);
          const duplicate=await repo.recordAdventureActivityCompletion({...snap,expectedLaunchToken:token});
          check(duplicate.sessionId===receipt.sessionId,'Receipt replay duplicated history');
          // Simulate loss of the live frame after durable official completion, before delivery.
          // A fresh mount must receive the pending receipt and save the applied identity.
          const disposeStart=performance.now();await sb.dispose();perf.record(framework,format,'dispose',disposeStart);check(!frame.isConnected,'World cleanup failed');
          deliveryStart=performance.now();const resumed=runtime=mount();await ready(resumed);
          const secondFrame=resumed.frame;
          try{await wait(()=>{
            if(error)throw Error(error);
            return resumed.getState().saveStatus==='saved'&&!resumed.getState().pendingReceipts.length&&repo.listPendingActivityReceipts(mod.id).length===0;
          },framework+' durable reward delivery');}catch(e){const state=resumed.getState();throw Error(String(e)+'; phase='+state.phase+', save='+state.saveStatus+', revision='+state.saveRevision+', pending='+state.pendingReceipts.length+', saveError='+state.saveError);}
          const record=await repo.readGameSave(scope);
          check(record&&hasAppliedAdventureReceipt(record.state,receipt.activityId),'Acknowledged reward missing from durable checkpoint');
          check(repo.listActivityReceipts(mod.id).length===1&&repo.listActivityReceipts(mod.id)[0].acknowledgedAt,'Receipt not persisted');
          host.style.width='844px';host.style.height='390px';
          await new Promise(r=>setTimeout(r,60));
          check(resumed.frame===secondFrame&&secondFrame.isConnected,'Viewport resize remounted world');
          host.style.width='390px';host.style.height='540px';
          const disposeAgain=performance.now();await resumed.dispose();perf.record(framework,format,'dispose',disposeAgain);runtime=null;
          const reopenStart=performance.now();db.close();db=await OfflineSqliteDatabase.open({backend});repo=new StudyRepository(db);perf.record(framework,format,'indexeddb-reopen',reopenStart);
          const reopened=await repo.readGameSave(scope);
          check(JSON.stringify(reopened)===JSON.stringify(record),'IndexedDB reopen changed world state');
          check(repo.listPendingActivityReceipts(mod.id).length===0,'Acknowledgement lost after reopen');
          const continued=runtime=mount({state:record.state,revision:record.revision});await ready(continued);
          check(continued.getState().resumedFromSave&&JSON.stringify(continued.getState().savedState)===JSON.stringify(record.state),'Continue did not load durable checkpoint');
          check(continued.getState().pendingReceipts.length===0,'Continue redelivered acknowledged reward');
          expected.push({id:mod.id,state:record.state,revision:record.revision,activityId:receipt.activityId});
        }finally{if(runtime){const t=performance.now();await runtime.dispose();perf.record(framework,format,'dispose',t);}}
      }
    }
    const backupStart=performance.now();const raw=await exportLibraryBackupJson(repo);perf.record('all','source','v3-export',backupStart);perf.backup(raw);
    const prepareStart=performance.now();const reviewed=await prepareLibraryBackup(raw);perf.record('all','source','v3-validate',prepareStart);
    check(reviewed.review.version===3&&reviewed.review.gameSaves===8&&reviewed.review.activityReceipts===8,'Complete v3 recovery counts');
    const restoreStart=performance.now();await restoreReviewedLibraryBackup(repo,reviewed);perf.record('all','source','v3-restore',restoreStart);
    for(const record of expected){
      const restored=await repo.readGameSave({moduleId:record.id,integrationType:'study_adventure'});
      check(restored?.revision===record.revision&&JSON.stringify(restored.state)===JSON.stringify(record.state),'Backup altered world progress');
      check(repo.getSavedAdventureProject(record.id)?.installed===false,'Restore bypassed explicit installation');
      check(repo.listActivityReceipts(record.id).some(r=>r.activityId===record.activityId&&r.acknowledgedAt),'Backup lost acknowledged receipt');
    }
    check(repo.getStorageStats().studySessions===8,'Expected exactly eight official sessions');
    return perf.report();
  }finally{host.remove();db.close();await removeDatabase(name);}
}
