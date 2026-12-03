import test from 'node:test';
import assert from 'node:assert/strict';
import {CANONICAL_SEED_FIXTURE} from '../data/seedStudySet';
import {MemoryPersistenceBackend,OfflineSqliteDatabase} from '../persistence/sqliteDatabase';
import {StudyRepository} from '../persistence/repository';
import {createSessionController} from '../engine/runtime/sessionController';
import {createSessionCompletionRecorder} from './sessionCompletionRecorder';

test('session recorder preserves snapshot across actual staged persistence rejection and coalesces successful saves',async()=>{
  class FailingBackend extends MemoryPersistenceBackend{
    fail=false;
    override async compareAndSwapBytes(expected:Uint8Array|null,bytes:Uint8Array){
      if(this.fail)throw Error('Controlled persistence failure');
      return super.compareAndSwapBytes(expected,bytes);
    }
  }
  const backend=new FailingBackend(),db=await OfflineSqliteDatabase.open({backend});
  try{
    const repo=new StudyRepository(db);
    const item=CANONICAL_SEED_FIXTURE.items.find(i=>i.item_type==='multiple_choice')!;
    if(item.item_type!=='multiple_choice')throw Error('Missing fixture');
    const set=await repo.createStudySet({title:'Recorder fixture',items:[item]});
    const queue=set.items.map(i=>({queueKey:i.id,studySetId:set.id,studySetTitle:set.title,item:i,moduleId:'standard',included:true}));
    const controller=createSessionController({queue,moduleName:'Session',supportedTypes:['multiple_choice'],token:'token',checkMode:'review_at_end',now:()=>0});
    const frame={};
    assert.equal(controller.handleMessage({source:frame,expectedSource:frame,data:{version:1,type:'STUDYVERSE_SESSION_SUBMIT',token:'token',revision:0,answer:{kind:'single_choice',choiceId:item.answer_key.evaluator.correct_choice_id}}}).accepted,true);
    const completion=controller.finish('completed')!;
    const recorder=createSessionCompletionRecorder(repo,completion,'custom',new Date().toISOString());
    const rows=()=>Number(db.raw.exec('SELECT COUNT(*) FROM study_sessions')[0].values[0][0]);
    backend.fail=true;
    const a=recorder.save();assert.equal(recorder.save(),a);
    await assert.rejects(a,/Controlled persistence failure/);assert.equal(rows(),0);
    backend.fail=false;
    // Changes to caller-owned completion must not affect the retained snapshot.
    completion.recordable[0].result.score=0;
    const retry=recorder.save();assert.equal(recorder.save(),retry);
    assert.equal((await retry)?.average_score,1);
    assert.equal(recorder.save(),retry);await recorder.save();assert.equal(rows(),1);
    assert.equal(Number(db.raw.exec('SELECT COUNT(*) FROM study_attempts')[0].values[0][0]),1);
    const reopened=await OfflineSqliteDatabase.open({backend});
    try{assert.equal(Number(reopened.raw.exec('SELECT COUNT(*) FROM study_sessions')[0].values[0][0]),1);}finally{reopened.close();}
  }finally{db.close();}
});
